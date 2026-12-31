import { Card } from '../ui/Card.tsx';
import { OrderRow } from '../ui/OrderRow.tsx';

export function Orders() {
  return (
    <main className="orders-page">
      <h1>Orders</h1>
      <Card>
        <ul className="orders">
          <OrderRow name="Rug" />
        </ul>
      </Card>
    </main>
  );
}
