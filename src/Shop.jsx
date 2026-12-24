import { useEffect, useRef, useState } from 'react';
import { ArrowRight, DoorOpen, ExternalLink, Pause, Play, Store } from 'lucide-react';
import { DEPARTMENTS } from '../shared/shop.js';

export function ShopGuide({ onVisit }) {
  return (
    <div className="shop-guide">
      <p>
        Choose a display to walk up to it. Aim at a piece and press E or select Pickup to look
        closer.
      </p>
      {DEPARTMENTS.map((section, index) => (
        <button key={section.id} onClick={() => onVisit(section)}>
          <span style={{ background: section.color }}>0{index + 1}</span>
          {section.name}
          <ArrowRight size={16} />
        </button>
      ))}
      <button onClick={() => onVisit('counter')}>
        <Store size={17} />
        Shopkeeper
        <ArrowRight size={16} />
      </button>
      <button onClick={() => onVisit('exit')}>
        <DoorOpen size={17} />
        Stairs to atrium
        <ArrowRight size={16} />
      </button>
    </div>
  );
}

// Descriptions use a little Markdown: blank lines between paragraphs, ## headings and *italics*.
function Description({ text }) {
  return (
    <div className="pickup-description" tabIndex={0} role="group" aria-label="Description">
      {text.split(/\n{2,}/).map((block, index) => {
        const heading = block.startsWith('## ');
        const Tag = heading ? 'h3' : 'p';
        const parts = (heading ? block.slice(3) : block).split(/\*([^*]+)\*/);
        return (
          <Tag key={index}>{parts.map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))}</Tag>
        );
      })}
    </div>
  );
}

export function ItemView({ selection, world }) {
  const { department, item } = selection;
  const dialog = useRef(null);
  const lastX = useRef(0);
  const [spinning, setSpinning] = useState(true);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  function spin(value) {
    if (world.pickup) world.pickup.spinning = value;
    setSpinning(value);
  }
  return (
    <dialog
      className="pickup"
      ref={dialog}
      aria-label={'Pickup · ' + item.name}
      onCancel={() => world.putDown()}
    >
      <div
        className="spin-area"
        aria-label="Drag to rotate"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          lastX.current = e.clientX;
          spin(false);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId) && world.pickup) {
            world.pickup.angle += (e.clientX - lastX.current) * 0.015;
            lastX.current = e.clientX;
          }
        }}
      />
      <div className="pickup-card">
        <div className="eyebrow">C.A. Shop · {department}</div>
        <h2>{item.name}</h2>
        {item.description && <Description text={item.description} />}
        <div className="pickup-buttons">
          <button onClick={() => spin(!spinning)}>
            {spinning ? <Pause size={15} /> : <Play size={15} />}
            {spinning ? 'Pause spin' : 'Spin'}
          </button>
          {/^https:\/\//i.test(item.shopifyUrl) && (
            <a href={item.shopifyUrl} target="_blank" rel="noopener noreferrer">
              View on Shopify <ExternalLink size={14} />
            </a>
          )}
          <button onClick={() => world.putDown()}>
            Put down <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </dialog>
  );
}
