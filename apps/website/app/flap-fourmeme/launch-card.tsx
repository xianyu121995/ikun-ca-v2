import React from "react";
import type { LaunchRow, LaunchView } from "../../lib/flap-launch-profile";

function Row({ row }: { row: LaunchRow }) {
  const body = row.mono ? <code className="ff-addr">{row.value}</code> : row.value;
  return <div className="ff-field">
    <dt>{row.label}</dt>
    <dd>{row.href ? <a href={row.href} rel="noreferrer">{body}</a> : body}</dd>
  </div>;
}

function Rows({ rows }: { rows: LaunchRow[] }) {
  return <dl className="ff-grid">{rows.map(row => <Row key={row.label} row={row} />)}</dl>;
}

export function LaunchSections({ view }: { view: LaunchView }) {
  return <div className="ff-launch">
    <h3>基本信息</h3>
    <Rows rows={view.basics} />
    {view.play.length ? <><h3>怎么玩</h3><Rows rows={view.play} /></> : null}
    {view.rules.length ? <><h3>规则说明</h3><ul className="ff-rules">{view.rules.map(line => <li key={line}>{line}</li>)}</ul></> : null}
    <h3>链上状态</h3>
    <p className="ff-hint">{view.chainNote}</p>
    <Rows rows={view.chain} />
  </div>;
}
