"use client";

import { KdsScreen } from "@/components/kds/KdsScreen";
import { ServiceAuthGate } from "@/components/service/ServiceAuthGate";

export default function KdsPage() {
  return (
    <ServiceAuthGate service="kds">
      <KdsScreen />
    </ServiceAuthGate>
  );
}
