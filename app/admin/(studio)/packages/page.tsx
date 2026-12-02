"use client";

import { FormEvent, useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";
import "./packages.css";

type PackageRow = {
  id: string;
  name: string;
  price: number;
  description: string;
  duration: string;
  deliverables: string;
};

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function shown(value: string) {
  const text = value.trim();
  return text || "—";
}

export default function PackagesPage() {
  const { call, session } = usePortalContext();
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function load() {
    const data = await call("/api/admin/packages");
    setPackages(data as unknown as PackageRow[]);
  }

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    setError("");
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load packages."))
      .finally(() => setLoading(false));
  }, [session]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setError("");
    try {
      await call("/api/admin/packages", {
        method: "POST",
        body: JSON.stringify({
          name: data.get("name"),
          price: Number(data.get("price")),
          description: data.get("description"),
          deliverables: data.get("deliverables"),
          duration: data.get("duration"),
        }),
      });
      form.reset();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save package.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="package-board">
      <header className="package-header">
        <h1>Photography Packages</h1>
        <p className="package-lead">Create and manage your studio&apos;s photography collections.</p>
      </header>

      <form className="package-form" onSubmit={create}>
        <section className="package-section">
          <p className="package-kicker">Package details</p>
          <div className="package-fields">
            <label className="package-field">
              <span>Package name</span>
              <input name="name" required />
            </label>
            <label className="package-field">
              <span>Price</span>
              <input name="price" type="number" min="0" step="0.01" required />
            </label>
            <label className="package-field">
              <span>Duration</span>
              <input name="duration" />
            </label>
          </div>
        </section>
        <section className="package-section">
          <p className="package-kicker">Offering</p>
          <div className="package-fields">
            <label className="package-field package-span">
              <span>Description</span>
              <textarea name="description" />
            </label>
            <label className="package-field package-span">
              <span>Deliverables</span>
              <textarea name="deliverables" />
            </label>
          </div>
        </section>
        <button className="package-save" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save Package"}
        </button>
      </form>

      {error && <p className="package-error" role="alert">{error}</p>}

      <section className="package-collection" aria-label="Existing packages">
        <h2>Existing packages</h2>
        {loading ? (
          <div className="package-skeleton" aria-hidden>
            <span />
            <span />
          </div>
        ) : packages.length === 0 ? (
          <div className="package-empty">
            <h2>No packages yet.</h2>
            <p>Saved photography packages will appear here.</p>
          </div>
        ) : (
          <div className="package-grid">
            {packages.map((pkg) => (
              <article className="package-card" key={pkg.id}>
                <h3>{pkg.name}</h3>
                <div className="package-meta">
                  <span className="package-price">{formatPrice(pkg.price)}</span>
                  <span className="package-duration">{shown(pkg.duration)}</span>
                </div>
                <p className="package-copy">
                  <span className="package-label">Description</span>
                  {shown(pkg.description)}
                </p>
                <p className="package-deliverables">
                  <span className="package-label">Deliverables</span>
                  {shown(pkg.deliverables)}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
