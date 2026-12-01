import { cn } from '@batonboard/ui';
import type { ReactNode } from 'react';
import { FlowBackdrop } from './flow-backdrop';

/**
 * ฉากของธีม Clay × Glass (สีและผิวอยู่ใน app/clay.css)
 * `flow` = พื้นหลังสีไหล ใช้เฉพาะหน้าหลัก หน้าห้องเปิดค้างนาน จึงใช้วงสีนิ่งให้ประหยัดแบต
 */
export function ClayShell({ flow = false, children }: { flow?: boolean; children: ReactNode }) {
  return (
    <div className="clay">
      <div aria-hidden className="clay-backdrop">
        <div className="clay-backdrop-view">
          <span />
          <span />
          <span />
          {flow && <FlowBackdrop />}
        </div>
      </div>
      {children}
    </div>
  );
}

/** คอลัมน์เดียวขนาดมือถือของ /play และห้อง */
export function Column({
  className,
  inert,
  children,
}: {
  className?: string;
  /** true = กดหรือโฟกัสข้างในไม่ได้ (มีฉากเปิดเกมคลุมอยู่) */
  inert?: boolean;
  children: ReactNode;
}) {
  return (
    <main
      inert={inert}
      className={cn(
        'mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6',
        className,
      )}
    >
      {children}
    </main>
  );
}
