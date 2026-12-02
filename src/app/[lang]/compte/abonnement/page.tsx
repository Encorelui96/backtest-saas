import { RequireAuth } from "@/components/require-auth";
import { SubscriptionPage } from "@/components/subscription";

export default function SubscriptionRoute() {
  return (
    <RequireAuth>
      <SubscriptionPage />
    </RequireAuth>
  );
}
