import type { FaqGroup } from '@merqo/ui';

import { PRICING_LINE } from '@/components/landing/faq';

export const FAQ_TITLE = 'Frequently asked questions';

export const FAQ_INTRO =
  'Short answers about StockKit, the stock tracker for small vendors, which is in build.';

export const FAQ_GROUPS: FaqGroup[] = [
  {
    id: 'getting-started',
    heading: 'Getting started',
    rows: [
      {
        q: 'How do I get on the list?',
        a: 'StockKit is in build and has not been tried with vendors yet. Tap Join the waitlist on the StockKit home page and leave your email.',
      },
      {
        q: 'What do I need to use StockKit?',
        a: 'A phone or computer with a web browser, an internet connection, and a sign-in with Google or an email and password. There is no app to install.',
      },
      {
        q: 'What do I enter for each product?',
        a: 'A name, a unit such as kg or pcs, what one unit costs you, how many you have to start, and a low-stock number. You can edit these later.',
      },
    ],
  },
  {
    id: 'day-to-day',
    heading: 'Day to day',
    rows: [
      {
        q: 'Does StockKit track sales automatically?',
        a: 'Only QKit orders, and only if you turn it on. Link your QKit menu items to your products, and completed orders take stock. You log everything else by hand, and StockKit works out your stock value.',
      },
      {
        q: 'What counts as a stock movement?',
        a: 'Restock (adding stock), waste (removing spoiled/lost stock), or adjustment (correcting a count). Every movement is kept as a permanent record.',
      },
      {
        q: 'What if I log the wrong number?',
        a: 'You cannot edit or delete a past entry. Log an adjustment to correct the count, up or down, and the old entry stays in the history.',
      },
      {
        q: 'How will I know when stock is low?',
        a: 'Set a low-stock number on each product. When the count drops to that number or below, the product shows as low stock on your dashboard, and as out of stock at zero. You can also connect Telegram and turn on alerts for a message when a product turns low or out of stock. None are sent from 22:00 to 08:00 Singapore time; they are held until morning. Alerts are free on every plan. StockKit does not send texts or emails.',
      },
    ],
  },
  {
    id: 'cost-data-and-other-kits',
    heading: 'Cost, data and other kits',
    rows: [
      { q: 'What will it cost?', a: PRICING_LINE },
      {
        q: 'What information does StockKit keep?',
        a: "Your name, email and business name, plus the products, costs, counts and notes you enter. With QKit, it also keeps your menu links, the stock each order used, and a record of each QKit order processed: its order ID and, for sales without a link, the booth, item and quantity. It does not hold your customers' details. merqo does not check your counts against your real shelves.",
      },
      {
        q: 'Does StockKit connect to QKit or my other kits?',
        a: 'With QKit, yes. Turn it on from the QKit page and link your menu items to your products; orders completed after that take stock, and undoing a completion puts it back. Options and add-ons are not counted, and StockKit does not set sold-out limits in QKit. It does not connect to your other kits.',
      },
    ],
  },
];
