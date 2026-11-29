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
  const watch = [...view.basics, ...view.play];
  return <div className="ff-launch">
    {view.intro ? <><h3>玩法简介</h3><p className="ff-intro">{view.intro}</p></> : null}
    {view.core.length ? <><h3>核心规则</h3><ul className="ff-rules">{view.core.map(rule => <li key={rule.label}><strong>{rule.label}：</strong>{rule.text}</li>)}</ul></> : null}
    {watch.length ? <><h3>要盯的合约</h3><Rows rows={watch} /></> : null}
    <h3>链上状态</h3>
    <p className="ff-hint">{view.chainNote}</p>
    <Rows rows={view.chain} />
  </div>;
}
