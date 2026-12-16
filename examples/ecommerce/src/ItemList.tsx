export interface Item {
  id: number;
  label: string;
}

export function ItemList({ title, items }: { title: string; items: Item[] | undefined }) {
  return (
    <div className="section" aria-busy={items === undefined}>
      <h2>{title}</h2>
      <ul>
        {items?.map((item) => (
          <li key={item.id}>{item.label}</li>
        ))}
      </ul>
    </div>
  );
}
