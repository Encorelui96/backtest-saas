import { notFound } from "next/navigation";

/** Every address no page answers: shows [lang]/not-found.tsx inside the site's frame rather than Next.js's bare 404. */
export default function Unknown() {
  notFound();
}
