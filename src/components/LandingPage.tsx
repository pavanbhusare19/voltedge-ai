import React, { useState } from 'react';
import { formatCurrency } from '../config/currency';
import type { ActivePage } from '../types/ev';

interface LandingPageProps {
  onNavigate: (page: ActivePage) => void;
}

const FAQ_ITEMS = [
  {
    q: 'How does VoltEdge AI work without physical ESP32 hardware connected?',
    a: 'When physical ESP32 or OCPP chargers are unavailable, the built-in MQTT telemetry simulator generates realistic voltage, current, and session curves—clearly labeled as "Simulated" across every dashboard view.',
  },
  {
    q: 'Which IoT protocols and chargers are supported?',
    a: 'VoltEdge AI supports OCPP 1.6J / 2.0.1-ready commercial chargers as well as custom ESP32 edge controllers communicating over MQTT and ThingsBoard telemetry pipelines.',
  },
  {
    q: 'How does the AI load optimizer reduce electricity costs?',
    a: 'Our Python Scikit-learn regression and anomaly models forecast station demand 24 hours ahead, dynamically cap per-bay kW during peak utility windows, and recommend off-peak charging schedules.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalContext, setModalContext] = useState('Get Started');
  const [workEmail, setWorkEmail] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [elenaImgFailed, setElenaImgFailed] = useState(false);
  const [marcusImgFailed, setMarcusImgFailed] = useState(false);

  const openDemoModal = (contextTitle: string) => {
    setModalContext(contextTitle);
    setFeedbackMessage('');
    setModalOpen(true);
  };

  const closeDemoModal = () => {
    setModalOpen(false);
  };

  const handleDemoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workEmail.trim()) return;
    setFeedbackMessage(
      `Demo request logged for ${workEmail.trim()}. You can also explore the live Admin Console.`
    );
  };

  return (
    <div className="bg-light-surface text-light-on-surface font-body antialiased min-h-screen flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-dark-surface border-b border-dark-outline-variant pt-safe">
        <div className="max-w-7xl mx-auto px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-lg">
          <a href="#top" className="flex items-center gap-gutter-sm text-dark-on-surface shrink-0">
            <span className="w-9 h-9 rounded bg-electric-blue flex items-center justify-center text-light-on-primary">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                bolt
              </span>
            </span>
            <span className="font-headline text-title-lg text-dark-on-surface whitespace-nowrap">
              VoltEdge AI
            </span>
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-gutter-xl">
            <a
              href="#features"
              className="font-label text-label-lg text-dark-on-surface-variant hover:text-dark-on-surface transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Platform
            </a>
            <a
              href="#ai-optimization"
              className="font-label text-label-lg text-dark-on-surface-variant hover:text-dark-on-surface transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              AI Optimizer
            </a>
            <a
              href="#pricing"
              className="font-label text-label-lg text-dark-on-surface-variant hover:text-dark-on-surface transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="#faq"
              className="font-label text-label-lg text-dark-on-surface-variant hover:text-dark-on-surface transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center px-3 sm:px-gutter-md py-2 rounded border border-dark-outline-variant text-dark-on-surface hover:bg-dark-surface-container-high font-label text-label-lg transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Admin&nbsp;</span>Console
            </button>
            <button
              type="button"
              onClick={() => openDemoModal('Get Started')}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <span className="font-label text-label-lg">Get Started</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section (Dark Navy) */}
        <section className="bg-dark-surface text-dark-on-surface py-section border-b border-dark-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
              <div className="inline-flex items-center gap-gutter-sm self-start px-3 py-1 rounded-full bg-dark-surface-container-high border border-dark-outline-variant">
                <span className="w-2 h-2 rounded-full bg-emerald-green" aria-hidden="true" />
                <span className="font-label text-label-sm text-dark-secondary whitespace-nowrap">
                  Edge-Based AI + OCPP 2.0.1 Ready
                </span>
              </div>

              <h1 className="font-display text-display-lg-mobile md:text-display-lg text-dark-on-surface text-balance">
                Smart EV Charging Management
              </h1>

              <p className="font-body text-body-lg text-dark-on-surface-variant text-pretty max-w-prose">
                Orchestrate commercial EV chargers, automate edge-AI load balancing, and monitor
                real-time ESP32 &amp; MQTT station telemetry from a single high-availability command
                plane.
              </p>

              <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => openDemoModal('Get Started')}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <span className="font-label text-label-lg">Get Started</span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    arrow_forward
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openDemoModal('Request Demo')}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded border border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface hover:bg-dark-surface-container-high transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <span className="font-label text-label-lg">Request Demo</span>
                </button>
              </div>

              {/* Key Platform Metrics */}
              <div className="grid grid-cols-3 gap-gutter-md pt-gutter-md border-t border-dark-outline-variant">
                <div>
                  <p className="font-headline text-headline-md text-dark-on-surface tabular-nums">
                    99.4%
                  </p>
                  <p className="font-body text-body-md text-dark-on-surface-variant">
                    Charger Uptime
                  </p>
                </div>
                <div>
                  <p className="font-headline text-headline-md text-dark-secondary tabular-nums">
                    -28%
                  </p>
                  <p className="font-body text-body-md text-dark-on-surface-variant">
                    Peak Demand Cost
                  </p>
                </div>
                <div>
                  <p className="font-headline text-headline-md text-dark-on-surface tabular-nums">
                    &lt;120ms
                  </p>
                  <p className="font-body text-body-md text-dark-on-surface-variant">
                    Edge AI Inference
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-lg overflow-hidden border border-dark-outline-variant bg-dark-surface-container-low">
                {heroImgFailed ? (
                  <div className="w-full h-96 bg-gradient-to-br from-dark-surface-container-lowest via-dark-surface-container to-light-primary/30 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <span className="material-symbols-outlined text-5xl text-dark-secondary" aria-hidden="true">
                      ev_station
                    </span>
                    <p className="font-headline text-title-lg text-dark-on-surface">
                      Commercial EV Fast Charging Hub
                    </p>
                  </div>
                ) : (
                  <img
                    src="/src/assets/images/ev_charging_hero_1796619993158.jpg"
                    alt="Modern commercial EV fast charging station hub with electric SUV"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-96 object-cover"
                  />
                )}
                <div className="p-gutter-md bg-dark-surface-container border-t border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="material-symbols-outlined text-dark-secondary" aria-hidden="true">
                      psychology
                    </span>
                    <div>
                      <p className="font-label text-label-lg text-dark-on-surface">
                        AI Load Balancer Active
                      </p>
                      <p className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
                        Hub-04 • 312 kW / 400 kW Cap
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-dark-surface-container-high text-dark-secondary hover:bg-dark-surface-container font-label text-label-sm transition-colors whitespace-nowrap"
                  >
                    Simulated Preview
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Platform Features (Light Surface) */}
        <section id="features" className="py-section bg-light-surface">
          <div className="max-w-7xl mx-auto px-gutter-lg">
            <div className="max-w-2xl mb-gutter-xl flex flex-col gap-gutter-sm">
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
                Unified software for charging operators and energy teams
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">
                Built for commercial hubs, fleet depots, and smart campuses using OCPP, MQTT, and
                edge-AI forecasting.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              {/* Feature 1: AI Optimization */}
              <article
                id="ai-optimization"
                className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="w-11 h-11 rounded bg-light-surface-container-low flex items-center justify-center text-light-primary">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    psychology
                  </span>
                </div>
                <h3 className="font-headline text-title-lg text-light-on-surface">
                  AI-Powered Charging Optimization
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  Scikit-learn demand models predict hourly grid load, balance kW allocation across
                  bays, and flag abnormal energy draw before transformer limits trip.
                </p>
                <ul className="mt-auto pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
                  <li className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface">
                    <span className="material-symbols-outlined text-light-secondary text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>Dynamic load balancing</span>
                  </li>
                  <li className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface">
                    <span className="material-symbols-outlined text-light-secondary text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>Off-peak schedule recommendations</span>
                  </li>
                </ul>
              </article>

              {/* Feature 2: Charger Management */}
              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
                <div className="w-11 h-11 rounded bg-light-surface-container-low flex items-center justify-center text-light-secondary">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    ev_station
                  </span>
                </div>
                <h3 className="font-headline text-title-lg text-light-on-surface">
                  Charger &amp; Fleet Management
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  Monitor online/offline status, inspect live kW output, trigger remote start/stop
                  commands, and manage OCPP-ready or ESP32-MQTT hardware nodes.
                </p>
                <ul className="mt-auto pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
                  <li className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface">
                    <span className="material-symbols-outlined text-light-secondary text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>ESP32 + MQTT + ThingsBoard bridge</span>
                  </li>
                  <li className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface">
                    <span className="material-symbols-outlined text-light-secondary text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>Built-in hardware simulator mode</span>
                  </li>
                </ul>
              </article>

              {/* Feature 3: Energy Analytics & Tariffs */}
              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
                <div className="w-11 h-11 rounded bg-light-surface-container-low flex items-center justify-center text-light-primary">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    analytics
                  </span>
                </div>
                <h3 className="font-headline text-title-lg text-light-on-surface">
                  Energy Analytics &amp; Billing
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  Track kWh delivered, configure time-of-use tariffs per kWh, generate customer
                  invoices, and export revenue reports with payment-gateway readiness.
                </p>
                <ul className="mt-auto pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
                  <li className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface">
                    <span className="material-symbols-outlined text-light-secondary text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>Automated session invoicing</span>
                  </li>
                  <li className="flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface">
                    <span className="material-symbols-outlined text-light-secondary text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>Customer wallet &amp; slot booking</span>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Pricing Plans */}
        <section
          id="pricing"
          className="py-section bg-light-surface-container-low border-y border-light-outline-variant"
        >
          <div className="max-w-7xl mx-auto px-gutter-lg">
            <div className="max-w-2xl mb-gutter-xl flex flex-col gap-gutter-sm">
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
                Transparent pricing per active charger
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant">
                Start with our local simulator and scale to multi-site commercial deployments.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              {/* Starter */}
              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-sm">
                  <h3 className="font-headline text-title-lg text-light-on-surface">Starter</h3>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    For pilot sites &amp; single-station operators.
                  </p>
                  <div className="pt-gutter-sm flex items-center gap-gutter-xs">
                    <span className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface tabular-nums">
                      {formatCurrency(19, { whole: true })}
                    </span>
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      / charger / mo
                    </span>
                  </div>
                  <ul className="pt-gutter-md flex flex-col gap-gutter-sm border-t border-light-outline-variant">
                    <li className="font-body text-body-md text-light-on-surface">
                      Up to 10 EV chargers
                    </li>
                    <li className="font-body text-body-md text-light-on-surface">
                      MQTT &amp; OCPP simulator
                    </li>
                    <li className="font-body text-body-md text-light-on-surface">
                      Basic tariff &amp; invoice engine
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => openDemoModal('Starter Plan')}
                  className="w-full py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg transition-colors duration-150 whitespace-nowrap"
                >
                  Select Starter
                </button>
              </article>

              {/* Growth (Highlighted Dark Navy) */}
              <article className="h-full bg-dark-surface text-dark-on-surface border border-electric-blue rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <h3 className="font-headline text-title-lg text-dark-on-surface">Growth AI</h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-dark-secondary-container text-dark-on-secondary-container font-label text-label-sm whitespace-nowrap">
                      Most Popular
                    </span>
                  </div>
                  <p className="font-body text-body-md text-dark-on-surface-variant">
                    Full edge-AI load balancing &amp; fleet analytics.
                  </p>
                  <div className="pt-gutter-sm flex items-center gap-gutter-xs">
                    <span className="font-headline text-headline-lg-mobile md:text-headline-lg text-dark-on-surface tabular-nums">
                      {formatCurrency(39, { whole: true })}
                    </span>
                    <span className="font-body text-body-md text-dark-on-surface-variant">
                      / charger / mo
                    </span>
                  </div>
                  <ul className="pt-gutter-md flex flex-col gap-gutter-sm border-t border-dark-outline-variant">
                    <li className="font-body text-body-md text-dark-on-surface">
                      Up to 150 EV chargers
                    </li>
                    <li className="font-body text-body-md text-dark-on-surface">
                      AI demand prediction &amp; anomaly alerts
                    </li>
                    <li className="font-body text-body-md text-dark-on-surface">
                      Customer booking app &amp; wallet
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => openDemoModal('Growth AI Plan')}
                  className="w-full py-2.5 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg transition-colors duration-150 whitespace-nowrap"
                >
                  Start Growth Trial
                </button>
              </article>

              {/* Enterprise */}
              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-sm">
                  <h3 className="font-headline text-title-lg text-light-on-surface">Enterprise</h3>
                  <p className="font-body text-body-md text-light-on-surface-variant text-balance">
                    Custom SLA, ThingsBoard cluster &amp; ERP sync.
                  </p>
                  <div className="pt-gutter-sm flex items-center gap-gutter-xs">
                    <span className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
                      Custom
                    </span>
                  </div>
                  <ul className="pt-gutter-md flex flex-col gap-gutter-sm border-t border-light-outline-variant">
                    <li className="font-body text-body-md text-light-on-surface">
                      Unlimited stations &amp; edge nodes
                    </li>
                    <li className="font-body text-body-md text-light-on-surface">
                      Custom ML load models
                    </li>
                    <li className="font-body text-body-md text-light-on-surface">
                      24/7 NOC &amp; dedicated OCPP gateway
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => openDemoModal('Enterprise Sales')}
                  className="w-full py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg transition-colors duration-150 whitespace-nowrap"
                >
                  Contact Sales
                </button>
              </article>
            </div>
          </div>
        </section>

        {/* Customer Testimonials */}
        <section className="py-section bg-light-surface">
          <div className="max-w-7xl mx-auto px-gutter-lg">
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface mb-gutter-xl">
              Trusted by infrastructure operators
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
                <p className="font-body text-body-lg text-light-on-surface text-pretty">
                  &ldquo;VoltEdge AI cut our depot peak demand charges by 26% in the first quarter.
                  Having simulated MQTT testing alongside live OCPP telemetry saved weeks of
                  commissioning.&rdquo;
                </p>
                <div className="flex items-center gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                  {elenaImgFailed ? (
                    <div className="w-12 h-12 rounded-full bg-light-surface-container flex items-center justify-center font-headline text-title-md text-light-primary shrink-0">
                      EV
                    </div>
                  ) : (
                    <img
                      src="/src/assets/images/avatar_elena_1796619991999.jpg"
                      alt="Elena Vance"
                      referrerPolicy="no-referrer"
                      onError={() => setElenaImgFailed(true)}
                      className="w-12 h-12 rounded-full object-cover shrink-0"
                    />
                  )}
                  <div>
                    <p className="font-title text-title-md text-light-on-surface">Elena Vance</p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Fleet Operations Director, MetroGrid Transit
                    </p>
                  </div>
                </div>
              </article>

              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
                <p className="font-body text-body-lg text-light-on-surface text-pretty">
                  &ldquo;The anomaly detection caught a failing DC rectifier cooling fan before it
                  caused downtime. Our drivers love the instant invoice downloads and bay
                  reservations.&rdquo;
                </p>
                <div className="flex items-center gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                  {marcusImgFailed ? (
                    <div className="w-12 h-12 rounded-full bg-light-surface-container flex items-center justify-center font-headline text-title-md text-light-primary shrink-0">
                      MT
                    </div>
                  ) : (
                    <img
                      src="/src/assets/images/avatar_marcus_1796619991967.jpg"
                      alt="Marcus Thorne"
                      referrerPolicy="no-referrer"
                      onError={() => setMarcusImgFailed(true)}
                      className="w-12 h-12 rounded-full object-cover shrink-0"
                    />
                  )}
                  <div>
                    <p className="font-title text-title-md text-light-on-surface">Marcus Thorne</p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      CTO, Pacific Charge Networks
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section
          id="faq"
          className="py-section bg-light-surface-container-low border-t border-light-outline-variant"
        >
          <div className="max-w-4xl mx-auto px-gutter-lg">
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface mb-gutter-xl">
              Frequently asked questions
            </h2>

            <div className="flex flex-col gap-gutter-md">
              {FAQ_ITEMS.map((item, idx) => {
                const isExpanded = openFaqIndex === idx;
                return (
                  <div
                    key={item.q}
                    className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isExpanded ? null : idx)}
                      aria-expanded={isExpanded}
                      className="w-full px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md text-left"
                    >
                      <span className="font-title text-title-md text-light-on-surface">
                        {item.q}
                      </span>
                      <span
                        className={`material-symbols-outlined text-light-on-surface-variant transition-transform duration-150 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      >
                        expand_more
                      </span>
                    </button>
                    {isExpanded && (
                      <div className="px-gutter-lg pb-gutter-md text-body-md text-light-on-surface-variant">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-dark-surface text-dark-on-surface border-t border-dark-outline-variant py-gutter-xl">
        <div className="max-w-7xl mx-auto px-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-dark-secondary" aria-hidden="true">
                bolt
              </span>
              <span className="font-headline text-title-md text-dark-on-surface">VoltEdge AI</span>
            </div>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Edge-Based AI Smart EV Charging Station Optimizer
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-lg">
            <a
              href="#features"
              className="font-body text-body-md text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              Platform
            </a>
            <a
              href="#pricing"
              className="font-body text-body-md text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              Pricing
            </a>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="font-body text-body-md text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              Admin Dashboard
            </button>
            <span className="font-body text-body-md text-dark-on-surface-variant">
              © 2026 VoltEdge AI
            </span>
          </div>
        </div>
      </footer>

      {/* Demo / Get Started Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-dark-surface-container-lowest/80 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-modal-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md shadow-lg">
            <div className="flex items-center justify-between">
              <h3 id="demo-modal-title" className="font-headline text-title-lg text-light-on-surface">
                {modalContext}
              </h3>
              <button
                type="button"
                onClick={closeDemoModal}
                aria-label="Close modal"
                className="p-1 rounded hover:bg-light-surface-container-low text-light-on-surface-variant"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Launch the interactive Admin Dashboard or book a guided walkthrough with our EV
              engineering team.
            </p>
            <form onSubmit={handleDemoSubmit} className="flex flex-col gap-gutter-md">
              <div>
                <label
                  htmlFor="demo-email"
                  className="block font-label text-label-sm text-light-on-surface mb-1"
                >
                  Work Email
                </label>
                <input
                  id="demo-email"
                  type="email"
                  required
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="operator@metrogrid.io"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface focus:outline-none focus:ring-2 focus:ring-electric-blue"
                />
              </div>
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={closeDemoModal}
                  className="px-gutter-md py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg"
                >
                  Submit Request
                </button>
              </div>
            </form>
            {feedbackMessage && (
              <div className="flex flex-col gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant">
                <p className="font-body text-body-md text-light-secondary">{feedbackMessage}</p>
                <button
                  type="button"
                  onClick={() => {
                    closeDemoModal();
                    onNavigate('dashboard');
                  }}
                  className="self-start px-gutter-md py-2 rounded bg-dark-surface text-dark-on-surface font-label text-label-sm hover:bg-dark-surface-container-high"
                >
                  Launch Admin Console
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
