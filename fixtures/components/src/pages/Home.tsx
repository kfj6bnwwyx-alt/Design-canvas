import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { Field } from '../ui/Field.tsx';
import { OrderRow } from '../ui/OrderRow.tsx';

export function Home() {
  return (
    <main className="home">
      <Card>
        <p className="note">Written by the page, inside a card</p>
        <Button>Save</Button>
      </Card>
      <Field label="Name" />
      <ul className="orders">
        <OrderRow name="Lamp" />
        <OrderRow name="Chair" />
        <OrderRow name="Desk" />
      </ul>
    </main>
  );
}
