"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Reader from "@/components/reader/Reader";
import Link from "next/link";

function OpenBook() {
  const id = useSearchParams().get("id");
  return id ? <Reader key={id} id={id} /> : <Link href="/">В библиотеку</Link>;
}

export default function ReadPage() {
  return <Suspense fallback={null}><OpenBook /></Suspense>;
}
