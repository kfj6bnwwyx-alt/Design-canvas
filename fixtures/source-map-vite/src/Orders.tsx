export function Orders({ count }: { count: number }) {
  return (
    <section id="orders">
      <p className="tile pt-4">{count}</p>
    </section>
  );
}
