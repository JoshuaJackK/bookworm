import { cloudCode, isStatic, libraryKey, setCloudCode, setLibraryKey } from "./api";
import { syncClosedBooks } from "./journal";
import { migrateLibrary } from "./migration";
import { keepProfile, pendingRotation } from "./profile";
import { generateKey, rotateKey, validateKey } from "./remote";
import { libraryScope, remoteLibrary } from "./storage";

const active = () => isStatic ? cloudCode() : libraryKey();

export async function rotationStatus(code: string) {
  if (code !== active() || !remoteLibrary()) return;
  const pending = await pendingRotation(libraryScope());
  if (await pending.get()) return "pending";
  if (!navigator.onLine) return;
  if (isStatic) {
    const cloud = await import("./vault");
    if (await cloud.isRetired(code)) return "retired";
  } else {
    const result = await fetch("/api/sync-key", { cache: "no-store", headers: { "x-library-key": code } });
    if (result.status === 410) return "retired";
  }
}
function check(previous: string) {
  if (!navigator.onLine) throw new Error("Для этого действия нужен интернет.");
  if (!remoteLibrary()) throw new Error("Для смены кода откройте приложение по HTTPS или на localhost.");
  if (previous !== active()) throw new Error("Библиотека изменилась. Обновите страницу.");
}

export async function rotateSyncCode(previous: string, progress: (done: number, total: number) => void) {
  check(previous);
  const scope = libraryScope();
  const run = async () => {
    check(previous);
    const pending = await pendingRotation(scope);
    const saved = await pending.get();
    const cloud = isStatic ? await import("./vault") : null;
    const next = saved ?? (cloud ? cloud.newCode() : generateKey());
    if (!saved) {
      // Journal data keeps its device key and can also replay after a lost reply.
      await syncClosedBooks();
      await pending.set(next);
    }
    // Verify local storage can retain the binding before retiring any credentials.
    await keepProfile(scope, next);
    check(previous);
    if (cloud) {
      await cloud.rotateVault(previous, next, progress, async () => {
        await migrateLibrary("legacy", () => {});
      });
    } else await rotateKey(previous, next);
    if (active() !== previous) throw new Error("Библиотека изменилась. Обновите страницу.");
    if (isStatic) setCloudCode(next);
    else setLibraryKey(next);
    pending.clear();
    void syncClosedBooks(true).catch(() => {});
    return next;
  };
  return navigator.locks ? navigator.locks.request("bookworm.rotate", run) : run();
}

// Reuse this device's books only after the service confirms a direct replacement.
// Connecting an unrelated library must always select its own isolated profile.
export async function connectServerKey(next: string) {
  const previous = libraryKey();
  check(previous);
  const { replaces } = await validateKey(next, previous);
  check(previous);
  if (replaces) await keepProfile(libraryScope(), next);
  check(previous);
  setLibraryKey(next);
}

export async function connectCloudKey(next: string) {
  const previous = cloudCode();
  const cloud = await import("./vault");
  await cloud.connectVault(next);
  if (previous && previous !== next && await cloud.replacesVault(previous, next)) {
    check(previous);
    await keepProfile(libraryScope(), next);
    check(previous);
  }
}
