import { bookSrcSet } from "@/lib/bookImage";

/* Writing covers that have small, resized copies in /images/covers.
   Any cover not listed here still loads its original. */
export const HAS_COVER = new Set<string>([
  "JVctVyrXnsNVvywH",
  "MCXttAQrXWjbrZwu",
  "lBVfEEvNJImgWcOX",
  "FSFandVbrUOWvLdw",
  "JvbCKVMFTNzsMqmV",
  "KwlhbxEMysoUlOcj",
  "NVgVuYxAxiGeEtXi",
  "SSmCNHeHjMfLGrst",
  "UgwJlgcgwKJsJUWZ",
  "WZjCRmDtlnAAJehS",
  "ZwenuiulUZRUCcvr",
  "cBsoHKHdifGPPqMp",
  "gdGzKcqoQSnYsHDQ",
  "hywBIKpCuaiPMQUZ",
  "ialSUkNZAnOktXHn",
  "izBZwNmUtEdwSoEB",
  "jpujVgHDsYEmLklA",
  "ldXWOlcuMHGoFuvA",
  "nWVIiWkbQDKcNZwA",
  "owvbnOxfSkHvULCu",
  "umIbylPmPoShBQOU",
  "vrGAIidDzIkJxQyR",
]);

export function coverSrcSet(image?: string) {
  // a post that wears one of the book's paintings (2816 wide) gets that painting's smaller copies
  const book = bookSrcSet(image);
  if (book) return book;
  const m = image?.match(/\/([A-Za-z0-9]+)(?:-\d+)?\.(?:jpg|jpeg|png|webp)$/);
  if (!m || !HAS_COVER.has(m[1])) return undefined;
  return `/images/covers/${m[1]}-480.webp 480w, /images/covers/${m[1]}-960.webp 960w`;
}
