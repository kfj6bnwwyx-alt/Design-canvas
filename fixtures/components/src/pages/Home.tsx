import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { NameField } from '../ui/NameField.tsx';
import { OrderRow } from '../ui/OrderRow.tsx';

export function Home() {
  return (
    <main className="home">
      <Card>
        <p className="note">Written by the page, inside a card</p>
        <Button>Save</Button>
      </Card>
      <NameField />
      <ul className="orders">
        <OrderRow name="Lamp" />
        <OrderRow name="Chair" />
        <OrderRow name="Desk" />
      </ul>
    </main>
  );
}
