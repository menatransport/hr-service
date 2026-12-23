"use client";

import { useState } from "react";
import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { Drawer, DrawerSection } from "@/components/ui/drawer";
import { PhotoPreview } from "@/components/ui/photo-preview";

import { KPIS, LEAVE_LIMIT, MONTHS, baht, monthState, summarize, type AwardDriver } from "../_lib/award";
import { KpiCell, MARK_LABEL, MonthCell, StandingName, avatarTint, monthText, noResultText, standingTone, tone } from "./art";
import { profileHref } from "./award-table";
import s from "./award.module.css";

/**
 * แผงขวาของ พจส. หนึ่งคน — เส้นทาง 10 เดือน (กดเดือนเพื่อดูผล 7 ข้อ) + คุณสมบัติทั้งปี
 * · กล่องข้อความเป็นประโยคเดียวกับที่แอป MENA GO บอกคนขับ
 */
export function DriverDrawer({
  driver: d,
  initialMonth,
  published,
  onClose,
}: {
  driver: AwardDriver;
  initialMonth: number;
  published: number;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const sum = summarize(d);
  const award = sum.standing;
  const first = d.name.split(" ")[0];

  const say =
    award.kind === "out"
      ? `พี่${first} ปีนี้หมดสิทธิ์รางวัล (${award.reason}) ปีหน้าเริ่มใหม่ด้วยกันนะครับ`
      : award.kind === "none"
        ? `พี่${first} ผ่านมาแล้ว ${sum.passed} เดือน ปีนี้ยังไม่ถึงเกณฑ์ แต่ทุกเดือนยังนับครับ`
        : award.final
          ? `เย้! พี่${first} ได้${award.tier.label} ${baht(award.tier.amount)} บาทครับ`
          : `พี่${first} ผ่านมาแล้ว ${sum.passed} เดือน! ผ่านอีก ${sum.needMore} เดือน ได้${award.tier.label} ${baht(award.tier.amount)} บาท`;

  const m = d.months[month];
  const ms = monthState(m);

  return (
    <Drawer
      className={`${s.aw} ${s.panel}`}
      eyebrow="รายละเอียดรางวัล พจส."
      title={d.name}
      sub={
        <span className="flex flex-wrap items-center gap-x-2">
          {`${d.code} · ${d.fleet} · ${d.plate} · ${d.branch}`}
          <Link href={profileHref(d.code)} className="font-medium text-primary hover:underline">
            ทะเบียนประวัติ →
          </Link>
        </span>
      }
      badge={<span className="text-13"><StandingName standing={award} /></span>}
      onClose={onClose}
    >
      <div className="flex items-center gap-3 pb-4" style={avatarTint(d.code)}>
        <PhotoPreview src={d.photoUrl} name={d.name}>
          <Avatar name={d.name} src={d.photoUrl || null} size="lg" />
        </PhotoPreview>
        <div className={`${tone(standingTone(award))} ${s.say} min-w-0 flex-1 rounded-xl px-3.5 py-2.5 leading-relaxed`}>
          <p className="text-12">ข้อความที่คนขับเห็นในแอป</p>
          <p className="text-13-5 text-pretty">{say}</p>
        </div>
      </div>

      <DrawerSection title={`เส้นทาง ${MONTHS.length} เดือน · ผ่าน ${sum.passed}`}>
        <div role="radiogroup" aria-label="เลือกเดือน" className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
          {d.months.map((_, i) => {
            const on = i === month;
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${MONTHS[i].full} ${monthText(d, i)}`}
                onClick={() => setMonth(i)}
                className={`${s.press} flex min-h-11 flex-col items-center gap-0.5 rounded-lg border py-1.5 ${
                  on ? "border-primary bg-primary/10" : "border-transparent"
                }`}
              >
                <MonthCell d={d} month={i} />
                <span className={`text-12 ${on ? "font-semibold text-primary" : "text-mut"}`}>{MONTHS[i].short}</span>
              </button>
            );
          })}
        </div>
      </DrawerSection>

      <DrawerSection title={`ผล ${MONTHS[month].full} ${ms === "none" ? "" : `· ${MARK_LABEL[ms]}`}`}>
        {m && month > published ? <p className={`${s.tag} self-start px-2 py-0.5 text-12`}>ผลร่าง ยังไม่เผยแพร่ไปแอป</p> : null}
        {m ? (
          <ul key={month} className={`${s.swap} divide-y divide-line`}>
            {KPIS.map((k, i) => {
              const x = m.k[i];
              return (
                <li key={k.no} className="flex items-start gap-2.5 py-2">
                  <KpiCell mark={x} />
                  <div className="flex min-w-0 flex-1 flex-col leading-snug">
                    <span className="text-13 font-medium">
                      {k.no}. {k.title}
                    </span>
                    {x !== "pass" ? (
                      <span className={`text-12 ${x === "fail" ? s.fail : s.wait}`}>
                        {x === "fail" ? (m.notes?.[i] ?? "ไม่ผ่าน") : `รอข้อมูลจาก ${k.source[d.site]}`}
                      </span>
                    ) : null}
                    {k.subs.length === 1 ? (
                      <span className="text-12 text-mut">{k.subs[0]}</span>
                    ) : (
                      <details className="text-12 text-mut">
                        <summary className="w-fit cursor-pointer py-1 hover:text-primary">เกณฑ์ {k.subs.length} ข้อย่อย</summary>
                        <ul className="flex list-disc flex-col gap-0.5 pb-1 pl-4">
                          {k.subs.map((t) => <li key={t}>{t}</li>)}
                        </ul>
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-13 text-mut">
            {noResultText(d, month)}
            {d.startLabel ? ` · ${d.startLabel}` : ""}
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
      <dd className={bad ? `font-semibold ${s.fail}` : ""}>{children}</dd>
    </>
  );
}
