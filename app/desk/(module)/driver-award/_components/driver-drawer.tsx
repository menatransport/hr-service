"use client";

import { useState } from "react";
import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { Drawer, DrawerSection } from "@/components/ui/drawer";
import { PhotoPreview } from "@/components/ui/photo-preview";

import { KPIS, LEAVE_LIMIT, MONTHS, baht, monthState, summarize, type AwardDriver } from "../_lib/award";
import { MARK_LABEL, MarkDot, NongGo, StandingChip } from "./art";
import { profileHref } from "./driver-cell";

/**
 * แผงขวาของ พจส. หนึ่งคน — เส้นทาง 10 เดือน (กดเดือนเพื่อดูผล 7 ข้อ) + คุณสมบัติทั้งปี
 * · ข้อความน้องโกเป็นประโยคเดียวกับที่แอป MENA GO บอกคนขับ
 */
export function DriverDrawer({
  driver: d,
  initialMonth,
  onClose,
}: {
  driver: AwardDriver;
  initialMonth: number;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const sum = summarize(d);
  const s = sum.standing;
  const first = d.name.split(" ")[0];

  const say =
    s.kind === "out"
      ? `พี่${first} ปีนี้หมดสิทธิ์รางวัล (${s.reason}) ปีหน้าเริ่มใหม่ด้วยกันนะครับ`
      : s.kind === "none"
        ? `พี่${first} ผ่านมาแล้ว ${sum.passed} เดือน ปีนี้ยังไม่ถึงเกณฑ์ แต่ทุกเดือนยังนับครับ`
        : s.final
          ? `เย้! พี่${first} ได้${s.tier.label} ${baht(s.tier.amount)} บาทครับ`
          : `พี่${first} ผ่านมาแล้ว ${sum.passed} เดือน! ผ่านอีก ${sum.needMore} เดือน ได้${s.tier.label} ${baht(s.tier.amount)} บาท`;

  const m = d.months[month];
  const ms = monthState(m);

  return (
    <Drawer
      eyebrow="รางวัล พจส. · สิ่งที่คนขับเห็นในแอป"
      title={d.name}
      sub={
        <span className="flex flex-wrap items-center gap-x-2">
          {`${d.code} · ${d.fleet} · ${d.plate} · ${d.branch}`}
          <Link href={profileHref(d.code)} className="font-medium text-primary hover:underline">
            ทะเบียนประวัติ →
          </Link>
        </span>
      }
      badge={<StandingChip standing={s} />}
      onClose={onClose}
    >
      <div className="flex items-center gap-3 pb-4">
        <PhotoPreview src={d.photoUrl} name={d.name}>
          <Avatar name={d.name} src={d.photoUrl || null} size="lg" />
        </PhotoPreview>
        <NongGo mood={s.kind === "tier" ? (s.final ? "cheer" : "happy") : "wink"} size={56} />
        <p className="rounded-box border border-line bg-soft px-3.5 py-2.5 text-13-5 leading-relaxed text-pretty">{say}</p>
      </div>

      <DrawerSection title={`เส้นทาง ${MONTHS.length} เดือน · ผ่าน ${sum.passed}`}>
        <div role="radiogroup" aria-label="เลือกเดือน" className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
          {d.months.map((mm, i) => {
            const st = monthState(mm);
            const on = i === month;
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${MONTHS[i].full} · ${MARK_LABEL[st]}`}
                onClick={() => setMonth(i)}
                className={`flex flex-col items-center gap-1 rounded-field py-1.5 transition-colors ${
                  on ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-base-200"
                }`}
              >
                <MarkDot mark={st} />
                <span className={`text-11 ${on ? "font-semibold text-primary" : "text-mut"}`}>{MONTHS[i].short}</span>
              </button>
            );
          })}
        </div>
      </DrawerSection>

      <DrawerSection title={`ผล ${MONTHS[month].full} ${ms === "none" ? "" : `· ${MARK_LABEL[ms]}`}`}>
        {m ? (
          <ul className="flex flex-col gap-1.5">
            {KPIS.map((k, i) => {
              const x = m.k[i];
              return (
                <li
                  key={k.no}
                  className={`flex items-start gap-2.5 rounded-field border px-3 py-2 ${
                    x === "fail" ? "border-st-wait-line bg-st-wait/40" : x === "pending" ? "border-dashed border-line-strong" : "border-line"
                  }`}
                >
                  <MarkDot mark={x} />
                  <span className="flex min-w-0 flex-1 flex-col leading-snug">
                    <span className="text-13 font-medium">
                      {k.no}. {k.title}
                    </span>
                    <span className={`text-12 ${x === "fail" ? "text-sla" : "text-mut"}`}>
                      {x === "fail" ? (m.notes?.[i] ?? "ไม่ผ่าน") : x === "pending" ? `รอข้อมูลจาก ${k.source[d.site]}` : k.detail}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-13 text-mut">
            {d.resigned && month >= d.resigned.month
              ? `ลาออกแล้ว (${d.resigned.label})`
              : d.isNew
                ? `ยังไม่เริ่มงาน (${d.startLabel ?? "พจส.ใหม่"})`
                : "ยังไม่มีผลเดือนนี้"}
          </p>
        )}
      </DrawerSection>

      <DrawerSection title="คุณสมบัติทั้งปี">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-13">
          <Fact label="วันลารวม" bad={d.yearly.leaveDays > LEAVE_LIMIT}>
            {d.yearly.leaveDays} / {LEAVE_LIMIT} วัน
          </Fact>
          <Fact label="อุบัติเหตุฝ่ายผิด" bad={d.yearly.faultAccidents > 0}>
            {d.yearly.faultAccidents ? `${d.yearly.faultAccidents} ครั้ง` : "ไม่มี"}
          </Fact>
          <Fact label="หนังสือเตือน" bad={d.yearly.warnings > 0}>
            {d.yearly.warnings ? `${d.yearly.warnings} ฉบับ` : "ไม่มี"}
          </Fact>
          <Fact label="ประเภท">{d.isNew ? `พจส.ใหม่ · ${d.startLabel} (มีสิทธิ์ดาวรุ่ง)` : "พจส. เดิม"}</Fact>
          {d.transfer ? <Fact label="ย้ายสาขา">{d.transfer}</Fact> : null}
          {d.resigned ? (
            <Fact label="สถานะ" bad>
              ลาออก {d.resigned.label} — หมดสิทธิ์
            </Fact>
          ) : null}
        </dl>
      </DrawerSection>
    </Drawer>
  );
}

function Fact({ label, bad, children }: { label: string; bad?: boolean; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-mut">{label}</dt>
      <dd className={bad ? "font-semibold text-sla" : ""}>{children}</dd>
    </>
  );
}
