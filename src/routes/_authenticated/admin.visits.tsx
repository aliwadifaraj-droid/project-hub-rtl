import { createFileRoute } from "@tanstack/react-router";
import { AdminVisitCounter } from "@/components/admin-visit-counter";

export const Route = createFileRoute("/_authenticated/admin/visits")({
  component: VisitsAdminPage,
});

function VisitsAdminPage() {
  return <AdminVisitCounter />;
}
