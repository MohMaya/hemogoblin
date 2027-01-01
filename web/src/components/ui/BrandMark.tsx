import {
  AudioLines,
  BookOpen,
  Clock,
  Cloud,
  ContactRound,
  Flame,
  GraduationCap,
  ListChecks,
  Mail,
  NotebookText,
  Phone,
  Search,
  Users,
  Workflow,
  Activity,
  Brain,
  FolderOpen,
  Globe,
  Server,
  Terminal,
} from 'lucide-react';
import {
  siAirtable,
  siVercel,
  siGoogle,
  siGooglecloud,
  siFirebase,
  siExcalidraw,
  siTldraw,
  siResend,
  siExpo,
  siCaldotcom,
  siCalendly,
  siClickup,
  siDigitalocean,
  siGit,
  siGitbook,
  siGooglechrome,
  siGrafana,
  siIntercom,
  siLucid,
  siMiro,
  siMongodb,
  siNeon,
  siNetlify,
  siPaypal,
  siPerplexity,
  siPosthog,
  siPostman,
  siRailway,
  siTodoist,
  siZapier,
  siAnthropic,
  siAtlassian,
  siBrave,
  siClaude,
  siClaudecode,
  siCloudflare,
  siCursor,
  siDatadog,
  siFigma,
  siGithub,
  siGitlab,
  siGoogledrive,
  siGooglegemini,
  siJira,
  siLinear,
  siNotion,
  siOpencode,
  siPostgresql,
  siSentry,
  siSqlite,
  siStripe,
  siSupabase,
  siUpstash,
  siWindsurf,
  siZedindustries,
} from 'simple-icons';
import mobbinMark from './brands/mobbin.svg';
import paperMark from './brands/paper.png';
import superlogicalMark from './brands/superlogical.svg';
import launchdarklyMark from './brands/launchdarkly.png';
import parallelMark from './brands/parallel.svg';
import knockMark from './brands/knock.svg';
import type { ClientSlug } from '../../types/protocol';

// Official 24x24 SVG paths sourced from simple-icons@11.15.0 for brands removed in v16.
const DRAWIO_PATH =
  'M19.69 13.419h-2.527l-2.667-4.555a1.292 1.292 0 001.035-1.28V4.16c0-.725-.576-1.312-1.302-1.312H9.771c-.726 0-1.312.576-1.312 1.301v3.435c0 .619.426 1.152 1.034 1.28l-2.666 4.555H4.309c-.725 0-1.312.576-1.312 1.301v3.435c0 .725.576 1.312 1.302 1.312h4.458c.726 0 1.312-.576 1.312-1.302v-3.434c0-.726-.576-1.312-1.301-1.312h-.437l2.645-4.523h2.059l2.656 4.523h-.438c-.725 0-1.312.576-1.312 1.301v3.435c0 .725.576 1.312 1.302 1.312H19.7c.726 0 1.312-.576 1.312-1.302v-3.434c0-.726-.576-1.312-1.301-1.312zM24 22.976c0 .565-.459 1.024-1.013 1.024H1.024A1.022 1.022 0 010 22.987V1.024C0 .459.459 0 1.013 0h21.963C23.541 0 24 .459 24 1.013z';

const AWS_PATH =
  'M6.763 10.036c0 .296.032.535.088.71.064.176.144.368.256.576.04.063.056.127.056.183 0 .08-.048.16-.152.24l-.503.335a.383.383 0 0 1-.208.072c-.08 0-.16-.04-.239-.112a2.47 2.47 0 0 1-.287-.375 6.18 6.18 0 0 1-.248-.471c-.622.734-1.405 1.101-2.347 1.101-.67 0-1.205-.191-1.596-.574-.391-.384-.59-.894-.59-1.533 0-.678.239-1.23.726-1.644.487-.415 1.133-.623 1.955-.623.272 0 .551.024.846.064.296.04.6.104.918.176v-.583c0-.607-.127-1.03-.375-1.277-.255-.248-.686-.367-1.3-.367-.28 0-.568.031-.863.103-.295.072-.583.16-.862.272a2.287 2.287 0 0 1-.28.104.488.488 0 0 1-.127.023c-.112 0-.168-.08-.168-.247v-.391c0-.128.016-.224.056-.28a.597.597 0 0 1 .224-.167c.279-.144.614-.264 1.005-.36a4.84 4.84 0 0 1 1.246-.151c.95 0 1.644.216 2.091.647.439.43.662 1.085.662 1.963v2.586zm-3.24 1.214c.263 0 .534-.048.822-.144.287-.096.543-.271.758-.51.128-.152.224-.32.272-.512.047-.191.08-.423.08-.694v-.335a6.66 6.66 0 0 0-.735-.136 6.02 6.02 0 0 0-.75-.048c-.535 0-.926.104-1.19.32-.263.215-.39.518-.39.917 0 .375.095.655.295.846.191.2.47.296.838.296zm6.41.862c-.144 0-.24-.024-.304-.08-.064-.048-.12-.16-.168-.311L7.586 5.55a1.398 1.398 0 0 1-.072-.32c0-.128.064-.2.191-.2h.783c.151 0 .255.025.31.08.065.048.113.16.16.312l1.342 5.284 1.245-5.284c.04-.16.088-.264.151-.312a.549.549 0 0 1 .32-.08h.638c.152 0 .256.025.32.08.063.048.12.16.151.312l1.261 5.348 1.381-5.348c.048-.16.104-.264.16-.312a.52.52 0 0 1 .311-.08h.743c.127 0 .2.065.2.2 0 .04-.009.08-.017.128a1.137 1.137 0 0 1-.056.2l-1.923 6.17c-.048.16-.104.263-.168.311a.51.51 0 0 1-.303.08h-.687c-.151 0-.255-.024-.32-.08-.063-.056-.119-.16-.15-.32l-1.238-5.148-1.23 5.14c-.04.16-.087.264-.15.32-.065.056-.177.08-.32.08zm10.256.215c-.415 0-.83-.048-1.229-.143-.399-.096-.71-.2-.918-.32-.128-.071-.215-.151-.247-.223a.563.563 0 0 1-.048-.224v-.407c0-.167.064-.247.183-.247.048 0 .096.008.144.024.048.016.12.048.2.08.271.12.566.215.878.279.319.064.63.096.95.096.502 0 .894-.088 1.165-.264a.86.86 0 0 0 .415-.758.777.777 0 0 0-.215-.559c-.144-.151-.416-.287-.807-.415l-1.157-.36c-.583-.183-1.014-.454-1.277-.813a1.902 1.902 0 0 1-.4-1.158c0-.335.073-.63.216-.886.144-.255.335-.479.575-.654.24-.184.51-.32.83-.415.32-.096.655-.136 1.006-.136.175 0 .359.008.535.032.183.024.35.056.518.088.16.04.312.08.455.127.144.048.256.096.336.144a.69.69 0 0 1 .24.2.43.43 0 0 1 .071.263v.375c0 .168-.064.256-.184.256a.83.83 0 0 1-.303-.096 3.652 3.652 0 0 0-1.532-.311c-.455 0-.815.071-1.062.223-.248.152-.375.383-.375.71 0 .224.08.416.24.567.159.152.454.304.877.44l1.134.358c.574.184.99.44 1.237.767.247.327.367.702.367 1.117 0 .343-.072.655-.207.926-.144.272-.336.511-.583.703-.248.2-.543.343-.886.447-.36.111-.734.167-1.142.167zM21.698 16.207c-2.626 1.94-6.442 2.969-9.722 2.969-4.598 0-8.74-1.7-11.87-4.526-.247-.223-.024-.527.272-.351 3.384 1.963 7.559 3.153 11.877 3.153 2.914 0 6.114-.607 9.06-1.852.439-.2.814.287.383.607zM22.792 14.961c-.336-.43-2.22-.207-3.074-.103-.255.032-.295-.192-.063-.36 1.5-1.053 3.967-.75 4.254-.399.287.36-.08 2.826-1.485 4.007-.215.184-.423.088-.327-.151.32-.79 1.03-2.57.695-2.994z';

const OPENAI_PATH =
  'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z';

const PLAYWRIGHT_PATH =
  'M23.996 7.462c-.056.837-.257 2.135-.716 3.85-.995 3.715-4.27 10.874-10.42 9.227-6.15-1.65-5.407-9.487-4.412-13.201.46-1.716.934-2.94 1.305-3.694.42-.853.846-.289 1.815.523.684.573 2.41 1.791 5.011 2.488 2.601.697 4.706.506 5.583.352 1.245-.219 1.897-.494 1.834.455Zm-9.807 3.863s-.127-1.819-1.773-2.286c-1.644-.467-2.613 1.04-2.613 1.04Zm4.058 4.539-7.769-2.172s.446 2.306 3.338 3.153c2.862.836 4.43-.98 4.43-.981Zm2.701-2.51s-.13-1.818-1.773-2.286c-1.644-.469-2.612 1.038-2.612 1.038ZM8.57 18.23c-4.749 1.279-7.261-4.224-8.021-7.08C.197 9.831.044 8.832.003 8.188c-.047-.73.455-.52 1.415-.354.677.118 2.3.261 4.308-.28a11.28 11.28 0 0 0 2.41-.956c-.058.197-.114.4-.17.61-.433 1.618-.827 4.055-.632 6.426-1.976.732-2.267 2.423-2.267 2.423l2.524-.715c.227 1.002.6 1.987 1.15 2.838a5.914 5.914 0 0 1-.171.049Zm-4.188-6.298c1.265-.333 1.363-1.631 1.363-1.631l-3.374.888s.745 1.076 2.01.743Z';

const VSCODE_PATH =
  'M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z';

function SimpleIconSvg(props: {
  readonly path: string;
  readonly size: number;
  readonly color?: string;
  readonly className?: string;
}) {
  return (
    <svg
      width={props.size}
      height={props.size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      style={props.color ? { color: props.color } : undefined}
      className={props.className ?? 'shrink-0 text-ink'}
    >
      <path d={props.path} />
    </svg>
  );
}

function SlackMark(props: { readonly size: number }) {
  return (
    <svg
      width={props.size}
      height={props.size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#E01E5A"
        d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313z"
      />
      <path
        fill="#36C5F0"
        d="M8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z"
      />
      <path
        fill="#2EB67D"
        d="M18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312z"
      />
      <path
        fill="#ECB22E"
        d="M15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z"
      />
    </svg>
  );
}

export function BrandMark(props: { readonly size?: number; readonly className?: string }) {
  const size = props.size ?? 20;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={props.className}
    >
      <path
        d="M23.8 20.6L18.0 16.5L15.5 8.2L12.6 16.4L14.8 23.5L19.0 28.8"
        stroke="var(--brand-drop)"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
        strokeLinecap="butt"
      />
      <path
        d="M40.2 20.6L46.0 16.5L48.5 8.2L51.4 16.4L49.2 23.5L45.0 28.8"
        stroke="var(--brand-drop)"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
        strokeLinecap="butt"
      />
      <path
        d="M32.0 6.8L47.07 32.30C48.65 34.97 49.5 38.01 49.5 41.2C49.5 50.865 41.665 58.7 32.0 58.7C22.335 58.7 14.5 50.865 14.5 41.2C14.5 38.01 15.35 34.97 16.93 32.30Z"
        stroke="var(--brand-drop)"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
      />
      <path
        d="M32.0 16.4L42.74 35.0C43.82 36.87 44.4 39.0 44.4 41.2C44.4 48.05 38.85 53.6 32.0 53.6C25.15 53.6 19.6 48.05 19.6 41.2C19.6 39.0 20.18 36.87 21.26 35.0Z"
        fill="var(--brand-drop)"
        fillOpacity="0.22"
      />
      <path
        d="M40.1 38.2C41.5 43.2 38.5 48.4 32.4 49.4C36.6 47.4 39.2 43.1 40.1 38.2Z"
        fill="var(--brand-drop)"
      />
    </svg>
  );
}

const connectorBrands = new Map([
  ['vercel', siVercel],
  ['google-workspace', siGoogle],
  ['gcp', siGooglecloud],
  ['firebase', siFirebase],
  ['excalidraw-plus', siExcalidraw],
  ['excalidraw', siExcalidraw],
  ['tldraw', siTldraw],
  ['resend-local', siResend],
  ['resend', siResend],
  ['expo', siExpo],
  ['airtable', siAirtable],
  ['calcom', siCaldotcom],
  ['calendly', siCalendly],
  ['chrome-devtools', siGooglechrome],
  ['clickup', siClickup],
  ['digitalocean', siDigitalocean],
  ['git', siGit],
  ['gitbook', siGitbook],
  ['grafana', siGrafana],
  ['intercom', siIntercom],
  ['lucid', siLucid],
  ['miro', siMiro],
  ['mongodb', siMongodb],
  ['neon', siNeon],
  ['netlify', siNetlify],
  ['paypal', siPaypal],
  ['perplexity', siPerplexity],
  ['posthog', siPosthog],
  ['postman', siPostman],
  ['railway', siRailway],
  ['todoist', siTodoist],
  ['zapier', siZapier],
]);

const providerMarks = new Map<string, string>([
  ['knock', knockMark],
  ['parallel', parallelMark],
  ['launchdarkly', launchdarklyMark],
  ['superlogical', superlogicalMark],
  ['paper', paperMark],
  ['mobbin', mobbinMark],
]);

const connectorSymbols = new Map([
  ['apify', Workflow],
  ['apollo', Users],
  ['attio', ContactRound],
  ['aws-knowledge', BookOpen],
  ['azure', Cloud],
  ['close', Phone],
  ['deepwiki', BookOpen],
  ['exa', Search],
  ['firecrawl', Flame],
  ['fireflies', AudioLines],
  ['granola', NotebookText],
  ['klaviyo', Mail],
  ['microsoft-learn', GraduationCap],
  ['monday', ListChecks],
  ['tavily', Search],
  ['time', Clock],
]);

export function IntegrationIcon(props: {
  readonly slug: string;
  readonly transportKind?: 'http' | 'stdio';
  readonly size?: number;
}) {
  const size = props.size ?? 15;
  const s = props.slug.toLowerCase();
  const cls = 'shrink-0 text-ink-secondary';

  const mark = providerMarks.get(s);
  if (mark) return <img src={mark} width={size} height={size} className="shrink-0" alt="" />;
  const brand = connectorBrands.get(s);
  if (brand) {
    const color = brand.hex === '000000' || brand.hex === 'FFFFFF' ? undefined : `#${brand.hex}`;
    return <SimpleIconSvg path={brand.path} size={size} color={color} />;
  }
  if (s === 'drawio') return <SimpleIconSvg path={DRAWIO_PATH} size={size} />;
  if (s === 'drawio-local') return <SimpleIconSvg path={DRAWIO_PATH} size={size} />;
  if (s === 'aws') return <SimpleIconSvg path={AWS_PATH} size={size} />;
  if (s === 'aws-local') return <SimpleIconSvg path={AWS_PATH} size={size} />;
  if (s === 'openai-docs') return <SimpleIconSvg path={OPENAI_PATH} size={size} />;
  const SymbolIcon = connectorSymbols.get(s);
  if (SymbolIcon) return <SymbolIcon size={size} className={cls} aria-hidden="true" />;

  if (s.includes('linear')) return <SimpleIconSvg path={siLinear.path} size={size} color="#5E6AD2" />;
  if (s.includes('github')) return <SimpleIconSvg path={siGithub.path} size={size} />;
  if (s.includes('gitlab')) return <SimpleIconSvg path={siGitlab.path} size={size} color="#FC6D26" />;
  if (s.includes('notion')) return <SimpleIconSvg path={siNotion.path} size={size} />;
  if (s.includes('slack')) return <SlackMark size={size} />;
  if (s.includes('figma')) return <SimpleIconSvg path={siFigma.path} size={size} color="#F24E1E" />;
  if (s.includes('sentry')) return <SimpleIconSvg path={siSentry.path} size={size} color="#7553FF" />;
  if (s.includes('stripe')) return <SimpleIconSvg path={siStripe.path} size={size} color="#635BFF" />;
  if (s.includes('supabase')) return <SimpleIconSvg path={siSupabase.path} size={size} color="#24B47E" />;
  if (s.includes('cloudflare')) return <SimpleIconSvg path={siCloudflare.path} size={size} color="#F38020" />;
  if (s.includes('context7') || s.includes('upstash')) {
    return <SimpleIconSvg path={siUpstash.path} size={size} color="#00B37E" />;
  }
  if (s.includes('postgres')) return <SimpleIconSvg path={siPostgresql.path} size={size} color="#3B82C4" />;
  if (s.includes('sqlite')) return <SimpleIconSvg path={siSqlite.path} size={size} color="#0F80CC" />;
  if (s.includes('playwright')) return <SimpleIconSvg path={PLAYWRIGHT_PATH} size={size} color="#2EAD33" />;
  if (s.includes('brave')) return <SimpleIconSvg path={siBrave.path} size={size} color="#FB542B" />;
  if (s.includes('jira')) return <SimpleIconSvg path={siJira.path} size={size} color="#2684FF" />;
  if (s.includes('atlassian')) return <SimpleIconSvg path={siAtlassian.path} size={size} color="#2684FF" />;
  if (s.includes('google-drive') || s.includes('gdrive') || s.includes('drive')) {
    return <SimpleIconSvg path={siGoogledrive.path} size={size} color="#4285F4" />;
  }
  if (s.includes('datadog')) return <SimpleIconSvg path={siDatadog.path} size={size} color="#8E5CC4" />;
  if (s.includes('claude')) return <SimpleIconSvg path={siClaude.path} size={size} color="#D97757" />;
  if (s.includes('anthropic')) return <SimpleIconSvg path={siAnthropic.path} size={size} color="#D97757" />;
  if (s.includes('gemini')) return <SimpleIconSvg path={siGooglegemini.path} size={size} color="#4285F4" />;
  if (s.includes('filesystem') || s === 'fs') {
    return <FolderOpen size={size} className={cls} aria-hidden="true" />;
  }
  if (s.includes('memory')) return <Brain size={size} className={cls} aria-hidden="true" />;
  if (s.includes('fetch')) return <Globe size={size} className={cls} aria-hidden="true" />;
  if (s.includes('search')) return <Activity size={size} className={cls} aria-hidden="true" />;
  if (props.transportKind === 'stdio') return <Terminal size={size} className={cls} aria-hidden="true" />;
  if (props.transportKind === 'http') return <Globe size={size} className={cls} aria-hidden="true" />;
  return <Server size={size} className={cls} aria-hidden="true" />;
}

export function ClientIcon(props: { readonly slug: ClientSlug; readonly size?: number }) {
  const size = props.size ?? 16;
  switch (props.slug) {
    case 'claude-desktop':
      return <SimpleIconSvg path={siClaude.path} size={size} color="#D97757" />;
    case 'claude-code':
      return <SimpleIconSvg path={siClaudecode.path} size={size} color="#D97757" />;
    case 'cursor':
      return <SimpleIconSvg path={siCursor.path} size={size} />;
    case 'codex':
      return <SimpleIconSvg path={OPENAI_PATH} size={size} />;
    case 'opencode':
      return <SimpleIconSvg path={siOpencode.path} size={size} />;
    case 'vscode':
      return <SimpleIconSvg path={VSCODE_PATH} size={size} color="#1F9CF0" />;
    case 'windsurf':
      return <SimpleIconSvg path={siWindsurf.path} size={size} color="#09B6A2" />;
    case 'zed':
      return <SimpleIconSvg path={siZedindustries.path} size={size} color="#2B72FF" />;
    case 'antigravity':
      return <SimpleIconSvg path={siGooglegemini.path} size={size} color="#4285F4" />;
  }
}
