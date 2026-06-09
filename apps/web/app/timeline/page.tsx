import { Suspense } from "react";
import { TimelinePage } from "@/components/timeline-page";

export default function TimelineRoute() {
  return (
    <Suspense fallback={null}>
      <TimelinePage />
    </Suspense>
  );
}
