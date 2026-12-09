/** Top of every inner page: a blue pill, a two-tone title (black + grey continuation), an optional lead. */
export function PageHead({ kicker, title, soft, children }: { kicker: string; title: string; soft?: string; children?: React.ReactNode }) {
  return (
    <section className="page-head">
      <div className="wrap" data-reveal="">
        <span className="pill">{kicker}</span>
        <h1 className="h1" style={{ marginTop: 18 }}>
          {title}
          {soft ? <span className="soft"> {soft}</span> : null}
        </h1>
        {children ? <div className="lead">{children}</div> : null}
      </div>
    </section>
  );
}
