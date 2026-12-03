import { useFeaturedShirts } from "@/hooks/useFeaturedShirts";
import { useT } from "@/i18n";
import { useFormatPrice } from "@/lib/currency";
import { FadeIn, PageEntrance, StaggerContainer, StaggerItem } from "@/components/MotionReveal";
import { ArrowUpRight, PackageCheck, Shield, Shirt, Sparkle } from "lucide-react";
import { Link } from "wouter";

export default function Campaign() {
  const t = useT();
  const formatPrice = useFormatPrice();
  // The four newest shirts in the real catalog; the first and last cards are the large ones.
  const { shirts, isLoading } = useFeaturedShirts(4);
  return (
    <PageEntrance>
      <main className="campaign-page">
        {/* Hero Section */}
        <section className="campaign-hero">
          <img
            src="/cfj-hero-fransco.jpg"
            alt={t("Terrace Lookbook Campaign")}
            className="campaign-hero-img"
          />
          <div className="campaign-hero-overlay">
            <FadeIn delay={0.1} y={15}>
              <p className="eyebrow light">{t("Field Notes / Issue 001")}</p>
            </FadeIn>
            <FadeIn delay={0.2} y={20}>
              <h1>
                {t("The Long Way")}
                <br />
                {t("to the Turnstile.")}
              </h1>
            </FadeIn>
            <FadeIn delay={0.3} y={20}>
              <p className="campaign-lead">
                {t("A visual study of anticipation, raw concrete concourses, and the quiet uniform of belonging before the whistle blows.")}
              </p>
            </FadeIn>
          </div>
        </section>

        {/* Narrative Intro */}
        <section className="campaign-manifesto">
          <FadeIn>
            <div className="manifesto-grid">
              <div className="manifesto-left">
                <span className="chapter-tag">{t("Chapter 01")}</span>
                <h2>{t("The feeling before anything begins.")}</h2>
              </div>
              <div className="manifesto-right">
                <p>
                  {t("Most football apparel is made for the pitch or the broadcast. We wanted to design for what happens around it: the evening walk under train arches, the damp steps of the stadium concourse, the condensation on the floodlights.")}
                </p>
                <p>
                  {t("So every shirt in our archive is a classic kit brought back brand new: the colours, crests and sponsors of the season it was worn, from the 1970s to the 2000s, ready to make that walk again.")}
                </p>
              </div>
            </div>
          </FadeIn>
        </section>

        {/* Visual Editorial Gallery */}
        <section className="campaign-gallery-section">
          <FadeIn>
            <div className="section-head">
              <div>
                <p className="eyebrow">{t("Visual Study / 001")}</p>
                <h2>{t("New in the Archive")}</h2>
              </div>
              <Link href="/shop" className="section-link">
                {t("Shop the pieces")} <ArrowUpRight size={16} />
              </Link>
            </div>
          </FadeIn>

          <div className="editorial-mosaic">
            {isLoading
              ? [0, 1, 2, 3].map(index => (
                  <div key={index} className={`mosaic-card mosaic-placeholder${index % 3 === 0 ? " large" : ""}`} aria-hidden="true">
                    <div className="mosaic-media" />
                  </div>
                ))
              : shirts.map((shirt, index) => (
                  <FadeIn key={shirt.id} className={`mosaic-card${index % 3 === 0 ? " large" : ""}`} delay={0.1 + index * 0.05}>
                    <Link href={`/products/${shirt.slug}`} className="mosaic-media">
                      <img src={shirt.image} alt={shirt.name} loading="lazy" />
                      <span className="mosaic-caption">
                        {t("Study {number} / {collection}", { number: String(index + 1).padStart(2, "0"), collection: shirt.collection })}
                      </span>
                    </Link>
                    <div className="mosaic-info">
                      <h3>{shirt.name}</h3>
                      <p>{formatPrice(shirt.price)}</p>
                      <Link href={`/products/${shirt.slug}`} className="text-link">
                        {t("View piece")} <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  </FadeIn>
                ))}
          </div>
        </section>

        {/* Pillars / Philosophy */}
        <section className="campaign-pillars">
          <FadeIn>
            <p className="eyebrow light">{t("Principles of Production")}</p>
            <h2>{t("Designed with intention.")}</h2>
          </FadeIn>

          <StaggerContainer className="pillars-grid" staggerDelay={0.15}>
            <StaggerItem className="pillar-item">
              <div className="pillar-icon">
                <Shirt size={24} strokeWidth={1.5} />
              </div>
              <h3>{t("Classic Kits, Brand New")}</h3>
              <p>
                {t("Every shirt arrives brand new in its bag: a replica of the original kit, with the club crest and the sponsor of that season.")}
              </p>
            </StaggerItem>

            <StaggerItem className="pillar-item">
              <div className="pillar-icon">
                <Shield size={24} strokeWidth={1.5} />
              </div>
              <h3>{t("Your Name on the Back")}</h3>
              <p>
                {t("Pick a legend's nameset or print your own name and number, and add the sleeve patch of the competition it was worn in.")}
              </p>
            </StaggerItem>

            <StaggerItem className="pillar-item">
              <div className="pillar-icon">
                <PackageCheck size={24} strokeWidth={1.5} />
              </div>
              <h3>{t("Tracked to Your Door")}</h3>
              <p>
                {t("Follow every order from payment to packing, shipping and delivery on its own tracking page.")}
              </p>
            </StaggerItem>
          </StaggerContainer>
        </section>

        {/* Timeline Log */}
        <section className="campaign-timeline">
          <FadeIn>
            <div className="timeline-header">
              <p className="eyebrow">{t("Concourse Logs")}</p>
              <h2>{t("18:42 — Matchday Sequence")}</h2>
            </div>
          </FadeIn>

          <div className="timeline-items">
            <FadeIn delay={0.1} className="timeline-row">
              <span className="time-stamp">17:15</span>
              <div className="timeline-content">
                <h4>{t("The Underpass")}</h4>
                <p>{t("Low rumble of passing trains overhead. Damp wool, cigarette smoke, and the hum of early arrivals.")}</p>
              </div>
            </FadeIn>

            <FadeIn delay={0.15} className="timeline-row">
              <span className="time-stamp">18:02</span>
              <div className="timeline-content">
                <h4>{t("The Corner Pub")}</h4>
                <p>{t("Pints in dim light. Debating squad selections over greaseproof paper programs.")}</p>
              </div>
            </FadeIn>

            <FadeIn delay={0.2} className="timeline-row">
              <span className="time-stamp">18:42</span>
              <div className="timeline-content">
                <h4>{t("The Turnstile")}</h4>
                <p>{t("The metallic click of the gate. Stepping out onto the concrete stairs as the floodlights hum to life.")}</p>
              </div>
            </FadeIn>
          </div>
        </section>

        {/* CTA Footer */}
        <section className="campaign-cta">
          <FadeIn>
            <Sparkle size={24} strokeWidth={1.25} />
            <h2>{t("Find your shirt")}</h2>
            <p>{t("Classic shirts from Serie A, the Premier League, La Liga and the international game.")}</p>
            <Link href="/shop" className="primary-button">
              {t("Explore the collection")} <ArrowUpRight size={16} />
            </Link>
          </FadeIn>
        </section>
      </main>
    </PageEntrance>
  );
}
