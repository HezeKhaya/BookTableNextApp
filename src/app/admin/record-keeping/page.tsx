import { redirect } from "next/navigation";

export default function LegacyRecordKeepingRedirect() {
  redirect("/invoices");
}
