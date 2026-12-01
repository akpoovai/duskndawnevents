"use client";

import { useSearchParams } from "next/navigation";
import { serviceBySlug } from "../content/services";
import { EnquiryForm } from "./enquiry-form";

export function EnquiryContactSection() {
  const params = useSearchParams();
  const serviceSlug = params.get("service") ?? "";
  const service = serviceSlug ? serviceBySlug(serviceSlug) : undefined;

  return (
  <EnquiryForm
    defaultEventType={service?.eventType ?? params.get("eventType") ?? ""}
    defaultServicesInterested={service?.servicesInterestedIn ?? params.get("services") ?? ""}
    defaultSourceService={service?.name ?? params.get("sourceService") ?? ""}
  />
  );
}