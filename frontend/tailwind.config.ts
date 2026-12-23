import type { Config } from 'tailwindcss';

/**
 * Console 设计系统（G 参考版）
 *
 * 颜色统一走 CSS 变量（RGB 三元组），支持明/暗双主题。
 * 语义沿用原工程的 canvas / surface / line / ink / accent，
 * 取值改为 Vercel Console 语言：近黑文字、1px 浅灰分隔、极低饱和表面，
 * 蓝色只用于链接、聚焦与状态，不参与大面积装饰。
 */
const v = (name: string) => `rgb(var(--${name}-rgb) / <alpha-value>)`;

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}', './app/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: v('canvas'),
        surface: {
          DEFAULT: v('surface'),
          muted: v('surface-muted'),
          sunken: v('surface-sunken'),
        },
        line: {
          DEFAULT: v('line'),
          strong: v('line-strong'),
        },
        ink: {
          DEFAULT: v('ink'),
          soft: v('ink-soft'),
          muted: v('ink-muted'),
          faint: v('ink-faint'),
        },
        accent: {
          DEFAULT: v('accent'),
          ink: v('accent-ink'),
          soft: v('accent-soft'),
        },
        danger: {
          DEFAULT: v('danger'),
          soft: v('danger-soft'),
        },
        ok: {
          DEFAULT: v('ok'),
          soft: v('ok-soft'),
        },
        warn: {
          DEFAULT: v('warn'),
          soft: v('warn-soft'),
        },
        scrim: v('scrim'),
        user: { DEFAULT: v('user'), soft: v('user-soft') },
        think: { DEFAULT: v('think'), soft: v('think-soft') },
        act: { DEFAULT: v('act'), soft: v('act-soft') },
        /** 行动类别色：读取/写入/命令/联网/代理/元信息，暗色由 CSS 变量切换 */
        tool: {
          read: { DEFAULT: v('tool-read'), soft: v('tool-read-soft') },
          write: { DEFAULT: v('tool-write'), soft: v('tool-write-soft') },
          cmd: { DEFAULT: v('tool-cmd'), soft: v('tool-cmd-soft') },
          web: { DEFAULT: v('tool-web'), soft: v('tool-web-soft') },
          agent: { DEFAULT: v('tool-agent'), soft: v('tool-agent-soft') },
          meta: { DEFAULT: v('tool-meta'), soft: v('tool-meta-soft') },
        },
        /** 平台标识色：跨主题恒定，只用于 6px 圆点与极少量标签 */
        agent: {
          antigravity: '#6d5efc',
          claude: '#c2710c',
          workbuddy: '#0f9d58',
          trae: '#7c3aed',
          cursor: '#0891b2',
          copilot: '#475569',
          codex: '#0f766e',
          doubao: '#2563eb',
          default: '#737373',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '"Segoe UI Variable Text"',
          '"Segoe UI"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
        mono: [
          '"IBM Plex Mono"',
          '"Cascadia Mono"',
          '"JetBrains Mono"',
          'ui-monospace',
          'Consolas',
          'monospace',
        ],
      },
      fontSize: {
        '2xs': ['10px', '14px'],
        '3xs': ['9px', '12px'],
      },
      borderRadius: {
        sm: '4px',
        md: '6px',
        lg: '8px',
        card: '8px',
        panel: '10px',
      },
      boxShadow: {
        /** Console 语言不使用悬浮卡片阴影，保留极浅的 1px 层级 */
        card: '0 1px 2px rgba(0, 0, 0, 0.03)',
        lift: '0 1px 3px rgba(0, 0, 0, 0.06)',
        panel: '0 18px 48px rgba(0, 0, 0, 0.18)',
      },
      maxWidth: {
        shell: '1560px',
        reading: '820px',
      },
      transitionTimingFunction: {
        console: 'cubic-bezier(0.2, 0, 0, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
