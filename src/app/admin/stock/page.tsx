import { redirect } from "next/navigation";

export default function LegacyStockRedirect() {
  redirect("/stock");
}
