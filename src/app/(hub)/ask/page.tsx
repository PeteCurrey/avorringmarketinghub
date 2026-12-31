import { redirect } from "next/navigation";

/** Morgan's first address. */
export default function AskPage() {
  redirect("/morgan#chat");
}
