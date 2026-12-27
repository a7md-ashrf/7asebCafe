"use client";

import { ServiceAuthGate } from "@/components/service/ServiceAuthGate";
import { WaiterApp } from "@/components/waiter/WaiterApp";

export default function ServerAppPage() {
  return (
    <ServiceAuthGate service="waiter">
      <WaiterApp />
    </ServiceAuthGate>
  );
}
