import { translate as tr } from "./i18n";

export const storageError = () => new Error(tr("В браузере недостаточно места для книги. Освободите место и повторите попытку."));

export async function checkSpace(size: number) {
  let estimate: StorageEstimate | undefined;
  try { estimate = await navigator.storage?.estimate?.(); }
  catch { return; } // Estimates can be unavailable in private browsing.
  const { quota, usage } = estimate ?? {};
  // Reserve room for authentication tags, metadata and IndexedDB overhead.
  if (quota != null && usage != null && quota - usage < size + 1024 * 1024) throw storageError();
}

export function warnMobile(size: number) {
  if (size >= 200 * 1024 * 1024 && (matchMedia("(pointer: coarse)").matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) &&
      !window.confirm(tr("На телефоне вкладка может закрыться из-за нехватки памяти. Продолжить?")))
    throw new DOMException(tr("Импорт отменён."), "AbortError");
}
