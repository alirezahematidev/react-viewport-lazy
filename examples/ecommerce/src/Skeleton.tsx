/** Takes the same space as a loaded section, so nothing moves when content arrives. */
export function Skeleton({ title }: { title: string }) {
  return (
    <div className="section skeleton" aria-busy="true">
      <h2>{title}</h2>
    </div>
  );
}
