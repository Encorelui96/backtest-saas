import { RequireAuth } from "@/components/require-auth";
import { CancelPage } from "@/components/subscription";

export default function CancelRoute() {
  return (
    <RequireAuth>
      <CancelPage />
    </RequireAuth>
  );
}
