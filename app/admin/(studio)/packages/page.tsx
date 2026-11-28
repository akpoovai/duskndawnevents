"use client";

import { FormEvent, useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type PackageRow = { id: string; name: string; price: number; description: string; archived: boolean };

export default function PackagesPage() {
  const { call, session } = usePortalContext();
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [error, setError] = useState("");

  async function load() {
    const data = await call("/api/admin/packages");
    setPackages(data as unknown as PackageRow[]);
  }

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await call("/api/admin/packages", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          price: Number(form.get("price")),
          description: form.get("description"),
          deliverables: form.get("deliverables"),
          duration: form.get("duration"),
        }),
      });
      event.currentTarget.reset();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save package.");
    }
  }

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Packages</p>
          <h1>Photography packages</h1>
        </div>
      </header>
      <form className="panel-form" onSubmit={create}>
        <label>Name<input name="name" required /></label>
        <label>Price<input name="price" type="number" min="0" step="0.01" required /></label>
        <label>Duration<input name="duration" /></label>
        <label className="panel-span">Description<textarea name="description" /></label>
        <label className="panel-span">Deliverables<textarea name="deliverables" /></label>
        <button className="panel-button">Save package</button>
      </form>
      {error && <p className="panel-error">{error}</p>}
      <div className="panel-list">
        {packages.map((pkg) => (
          <article className="panel-section" key={pkg.id}>
            <strong>{pkg.name}</strong>
            <p>₹{pkg.price.toFixed(2)}</p>
            <p>{pkg.description}</p>
          </article>
        ))}
      </div>
    </>
  );
}