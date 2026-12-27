"use client";

import { useSearchParams } from "next/navigation";
import { serviceBySlug } from "../content/services";
import { EnquiryForm } from "./enquiry-form";

export function EnquiryContactSection() {
  const params = useSearchParams();
  const serviceSlug = params.get("service") ?? "";
  const service = serviceSlug ? serviceBySlug(serviceSlug) : undefined;
  const enquiryState = params.get("enquiry");

  if (enquiryState === "received") {
    return (
      <p className="reach-thanks" role="status">
        Thank you. Your enquiry has been received and we will be in touch shortly.
      </p>
    );
  }

  return (
    <>
      {enquiryState === "error" ? (
        <p className="reach-error" role="alert">
          Your enquiry could not be saved. Please check the form and try again.
        </p>
      ) : null}
      <EnquiryForm
        defaultEventType={service?.eventType ?? params.get("eventType") ?? ""}
        defaultServicesInterested={service?.servicesInterestedIn ?? params.get("services") ?? ""}
        defaultSourceService={service?.name ?? params.get("sourceService") ?? ""}
      />
    </>
  );
}