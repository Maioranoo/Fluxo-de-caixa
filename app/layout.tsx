import type { Metadata } from "next";
import "./globals.css";
import "./mobile-premium.css";
import "./finora-summary-mobile.css";
import "./finora-expenses-mobile.css";
import "./finora-financial-mobile.css";
import "./finora-more-mobile.css";
import "./finora-statement-mobile.css";
import "./finora-categories-mobile.css";
import "./statement-category-icons.css";
import "./summary-category-icons.css";
import "./finora-reports-mobile.css";
import "./mobile-value-privacy.css";
import "./finora-imports-mobile.css";
import "./finora-admin-mobile.css";
import "./financial-category-selectors-mobile.css";
import "./finora-movement-detail-mobile.css";
import "./mobile-feedback.css";
import "./mobile-navigation-history.css";
import "./report-chart-polish-mobile.css";
import "./historical-reports.css";
import "./report-comparisons.css";
import "./historical-statement-mobile.css";
import "./finora-desktop.css";

const siteUrl = "https://painel-financas.maioranoo.chatgpt.site";
const title = "Finanças da Família | Controle financeiro familiar";
const description = "Organize as finanças da família: acompanhe gastos, receitas, parcelas e saldo mensal, importe extratos e consulte relatórios em um painel compartilhado.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  alternates: { canonical: `${siteUrl}/` },
  icons: {
    icon: "/favicon.svg",
    // Home-screen icon requests may omit the private Site's login cookies.
    // Keep this image public; the financial app retains its existing access policy.
    apple: {
      url: "https://raw.githubusercontent.com/Maioranoo/Fluxo-de-caixa/e7d485f2b0d95af1f817c1cdc0023d7f7b629bde/public/apple-touch-icon.png",
      sizes: "180x180",
      type: "image/png",
    },
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Finanças da Família",
    url: `${siteUrl}/`,
    title,
    description,
    images: [`${siteUrl}/og.png`],
  },
  twitter: { card: "summary_large_image", title, description, images: [`${siteUrl}/og.png`] },
};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="pt-BR"><body>{children}</body></html>; }
