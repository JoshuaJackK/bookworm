"use client";
import { useLanguage } from "@/lib/client/i18n";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Reader from "@/components/reader/Reader";
import Link from "next/link";

function OpenBook() {
  const { tr } = useLanguage();
  const id = useSearchParams().get("id");
  return id ? <Reader key={id} id={id} /> : <Link href="/">{tr("В библиотеку")}</Link>;
}

export default function ReadPage() {
  return <Suspense fallback={null}><OpenBook /></Suspense>;
}
