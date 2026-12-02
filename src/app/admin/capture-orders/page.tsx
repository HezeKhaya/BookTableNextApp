import { redirect } from "next/navigation";

export default function LegacyCaptureOrdersRedirect() {
  redirect("/orders");
}
