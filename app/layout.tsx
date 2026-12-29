import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Meu Dinheiro 2.1 — Controle Financeiro Mensal',
  description:
    'Aplicativo interativo de controle financeiro mensal com placar em tempo real, 10 despesas editáveis, calculadora de economia, meta mensal, regra 50/30/20 e resumo para WhatsApp.',
  openGraph: {
    title: 'Meu Dinheiro 2.1 — Controle Financeiro Mensal',
    description:
      'Organize seu orçamento mensal em tempo real com placar fixo, metas de economia, regra 50/30/20 e exportação em arquivo HTML único.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Meu Dinheiro 2.1 — Controle Financeiro Mensal',
    description:
      'Organize seu orçamento mensal em tempo real com placar fixo, metas de economia, regra 50/30/20 e exportação em arquivo HTML único.',
  },
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('meu_dinheiro_2_1_theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (saved === 'dark' || (!saved && prefersDark)) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 transition-colors duration-200"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
