import { SITE_URL } from "@/lib/site";

/** The website's address, for links in emails. */
export const appUrl = () => process.env.NEXTAUTH_URL?.replace(/\/$/, "") || SITE_URL;

export function emailHtml(title: string, body: string, url: string, cta: string) {
  // Navy header band so the white SwiftBill logo (white tile, blue S) matches the website.
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Helvetica,Arial,sans-serif;color:#0f172a">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${title}</div>
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#070d1a;padding:22px 32px"><table cellpadding="0" cellspacing="0"><tr>
<td style="background:#ffffff;border-radius:8px;width:30px;height:30px;line-height:30px;text-align:center;font-size:17px;font-weight:800;color:#2563eb">S</td>
<td style="padding-left:10px;font-size:19px;font-weight:700;color:#ffffff">SwiftBill</td>
</tr></table></td></tr>
<tr><td style="padding:32px 32px 0;font-size:22px;font-weight:700">${title}</td></tr>
<tr><td style="padding:12px 32px 24px;font-size:15px;line-height:1.6;color:#475569">${body}</td></tr>
<tr><td style="padding:0 32px"><a href="${url}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">${cta}</a></td></tr>
<tr><td style="padding:24px 32px 32px;font-size:12px;color:#94a3b8;word-break:break-all">Or paste this link into your browser:<br>${url}</td></tr>
</table></td></tr></table></body></html>`;
}
