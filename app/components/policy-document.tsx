export function PolicyDocument({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: React.ReactNode;
}) {
  return (
    <main className="inner-page policy-page">
      <header className="policy-intro">
        <p className="eyebrow">Dusk & Dawn Events</p>
        <h1>{title}</h1>
        <p>{lede}</p>
      </header>
      <div className="policy-body">{children}</div>
    </main>
  );
}
