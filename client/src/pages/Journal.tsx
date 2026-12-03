import { useFeaturedShirts } from "@/hooks/useFeaturedShirts";
import { useT } from "@/i18n";
import { FadeIn, PageEntrance, StaggerContainer, StaggerItem } from "@/components/MotionReveal";
import { ArrowUpRight, BookOpen, Calendar, Clock, Filter, Sparkles, Tag, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

interface Article {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: "Field Notes" | "Fabric Studies" | "Culture" | "Lookbooks";
  readTime: string;
  date: string;
  /** Left out to show a shirt from the live catalog instead. */
  image?: string;
  excerpt: string;
  content: string[];
}

const ARTICLES: Article[] = [
  {
    id: "art-1",
    slug: "long-way-turnstile",
    title: "The Long Way to the Turnstile",
    subtitle: "A meditation on the quiet uniform of belonging and pre-match anticipation.",
    category: "Field Notes",
    readTime: "4 min read",
    date: "August 2026",
    image: "/cfj-hero-fransco.jpg",
    excerpt:
      "Before the stadium roars, before the tactical shape is revealed, there is the walk. Cold air on damp brickwork, train station concourses, and the shared language of silhouette.",
    content: [
      "It begins two hours before kickoff. The light begins to tilt behind the brutalist concrete tiers of the north stand, casting long diagonal shadows across the wet tarmac.",
      "In terrace culture, clothing was never about performance in the athletic sense. It was about performance in the sociological sense—a uniform that identified you to those in the know, while remaining completely invisible to authority and broadcast cameras.",
      "That is why our archive is built around classic shirts: the kits people actually wore on those steps, brought back brand new so they can make the walk again.",
      "When you step through the iron turnstile, the transition from cold city street to glowing green pitch is a sensory reset. The shirts in our archive were made for that exact threshold.",
    ],
  },
  {
    id: "art-2",
    slug: "collars-crests-colourways",
    title: "Collars, Crests & Colourways",
    subtitle: "How to read a classic shirt, and how to pick the right one.",
    category: "Fabric Studies",
    readTime: "4 min read",
    date: "July 2026",
    excerpt:
      "The collar, the crest, the sponsor and the kit maker: every classic shirt tells you its season if you know where to look.",
    content: [
      "Classic shirts are dated by their details. A wrap-over V-neck, a buttoned polo collar or a laced placket can place a shirt within a few seasons, long before you read the label.",
      "The crest and the sponsor finish the story. Clubs redrew their badges and changed shirt sponsors often, so the pairing on the chest usually points to one or two seasons only.",
      "Every shirt in our archive is a brand-new replica of the original, with the colours, crest and sponsor of its season. Sizing differs between shirts, so check the size guide on each product page before you order.",
    ],
  },
  {
    id: "art-3",
    slug: "the-geometry-of-floodlights",
    title: "The Geometry of Stadium Concrete",
    subtitle: "How the concrete grounds of the 70s, 80s and 90s shaped the kits worn in them.",
    category: "Culture",
    readTime: "5 min read",
    date: "June 2026",
    excerpt:
      "Diagonal stairways, cantilevers, and raw concrete. How the grounds of European football echo in the shirts of the same era.",
    content: [
      "Stadiums are monuments of civic geometry. From San Siro's spiral towers to the cantilevered steel roofs of northern England, the architecture of football is bold, honest, and unadorned.",
      "Many of the kits in our archive were designed in that same era: bold collars, geometric sleeve panels and shadow-striped fabrics that look as confident as the stands they were worn in.",
      "Wearing one today is an homage to the grounds that raised us, and to the seasons we still talk about.",
    ],
  },
  {
    id: "art-4",
    slug: "your-name-on-the-back",
    title: "Your Name on the Back",
    subtitle: "Custom names, numbers and sleeve patches for classic shirts.",
    category: "Lookbooks",
    readTime: "3 min read",
    date: "May 2026",
    excerpt:
      "A classic shirt becomes yours the moment a name goes on the back. Here is how namesets and sleeve patches work at CFJ.",
    content: [
      "Choose a ready-made nameset of the player who made the shirt famous, or print your own name and number on the back.",
      "For a custom nameset you can upload a picture of the lettering you want, so the print matches the era of the shirt.",
      "Sleeve patches finish the look: the league or competition badges of that season, added to your shirt before it ships.",
    ],
  },
];

const CATEGORIES = ["All", "Field Notes", "Fabric Studies", "Culture", "Lookbooks"] as const;

export default function Journal() {
  const t = useT();
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [email, setEmail] = useState("");
  // Articles without their own photo show real shirts from the catalog.
  const { shirts } = useFeaturedShirts(3);
  const articles = useMemo(() => {
    let next = 0;
    return ARTICLES.map(article =>
      article.image ? article : { ...article, image: shirts[next++]?.image ?? "/cfj_90s_study.jpg" }
    );
  }, [shirts]);

  const filteredArticles =
    selectedCategory === "All" ? articles : articles.filter(art => art.category === selectedCategory);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    toast.success(t("Thank you for subscribing to Notes from the Terrace."));
    setEmail("");
  };

  return (
    <PageEntrance>
      <main className="journal-page">
        {/* Header */}
        <section className="journal-header">
          <FadeIn delay={0.05} y={15}>
            <p className="eyebrow">{t("The Editorial Archive")}</p>
          </FadeIn>
          <FadeIn delay={0.15} y={20}>
            <h1>
              {t("Notes from")}
              <br />
              {t("the Terrace.")}
            </h1>
          </FadeIn>
          <FadeIn delay={0.25} y={20}>
            <p className="journal-lead">
              {t("Field notes, fabric studies, and cultural dispatches from the intersection of football memory and garment design.")}
            </p>
          </FadeIn>

          {/* Category Filter */}
          <div className="journal-categories" aria-label={t("Filter journal by topic")}>
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                className={selectedCategory === cat ? "active" : ""}
                onClick={() => setSelectedCategory(cat)}
              >
                {t(cat)}
              </button>
            ))}
          </div>
        </section>

        {/* Featured Top Article */}
        {selectedCategory === "All" && (
          <section className="featured-article-section">
            <FadeIn>
              <article className="featured-article-card" onClick={() => setActiveArticle(articles[0])}>
                <div className="featured-article-media">
                  <img src={articles[0].image} alt={t(articles[0].title)} />
                  <span className="featured-badge">{t("Featured Dispatch")}</span>
                </div>
                <div className="featured-article-body">
                  <div className="article-meta">
                    <span className="article-cat">{t(articles[0].category)}</span>
                    <span className="meta-dot">·</span>
                    <span>{t(articles[0].readTime)}</span>
                    <span className="meta-dot">·</span>
                    <span>{t(articles[0].date)}</span>
                  </div>
                  <h2>{t(articles[0].title)}</h2>
                  <p className="article-subtitle">{t(articles[0].subtitle)}</p>
                  <p className="article-excerpt">{t(articles[0].excerpt)}</p>
                  <button className="read-button">
                    {t("Read article")} <BookOpen size={15} />
                  </button>
                </div>
              </article>
            </FadeIn>
          </section>
        )}

        {/* Articles Grid */}
        <section className="journal-grid-section">
          <StaggerContainer className="journal-grid" staggerDelay={0.12}>
            {filteredArticles.map(article => (
              <StaggerItem key={article.id}>
                <article className="journal-card" onClick={() => setActiveArticle(article)}>
                  <div className="journal-card-img">
                    <img src={article.image} alt={t(article.title)} />
                    <span className="card-category">{t(article.category)}</span>
                  </div>
                  <div className="journal-card-info">
                    <div className="article-meta">
                      <span>{t(article.date)}</span>
                      <span className="meta-dot">·</span>
                      <span>{t(article.readTime)}</span>
                    </div>
                    <h3>{t(article.title)}</h3>
                    <p>{t(article.subtitle)}</p>
                    <span className="card-read-link">
                      {t("Read study")} <ArrowUpRight size={14} />
                    </span>
                  </div>
                </article>
              </StaggerItem>
            ))}
          </StaggerContainer>
        </section>

        {/* Newsletter Subscription */}
        <section className="journal-newsletter">
          <FadeIn>
            <p className="eyebrow">{t("Direct Correspondence")}</p>
            <h2>{t("Receive early access & printed field notes.")}</h2>
            <p>
              {t("Subscribers receive private drop links, editorial print previews, and invitations to Terrace archive pop-ups.")}
            </p>
            <form className="journal-subscribe-form" onSubmit={handleSubscribe}>
              <input
                type="email"
                placeholder={t("Your email address")}
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
              <button type="submit">
                {t("Subscribe")} <ArrowUpRight size={16} />
              </button>
            </form>
          </FadeIn>
        </section>

        {/* Article Reader Modal */}
        {activeArticle && (
          <div className="article-modal-overlay" onClick={() => setActiveArticle(null)}>
            <div className="article-modal-content" onClick={e => e.stopPropagation()}>
              <button
                className="close-modal-button"
                onClick={() => setActiveArticle(null)}
                aria-label={t("Close article reader")}
              >
                <X size={20} />
              </button>

              <div className="article-modal-head">
                <div className="article-meta">
                  <span className="article-cat">{t(activeArticle.category)}</span>
                  <span className="meta-dot">·</span>
                  <span>{t(activeArticle.readTime)}</span>
                  <span className="meta-dot">·</span>
                  <span>{t(activeArticle.date)}</span>
                </div>
                <h1>{t(activeArticle.title)}</h1>
                <p className="modal-subtitle">{t(activeArticle.subtitle)}</p>
              </div>

              <div className="modal-hero-image">
                <img src={activeArticle.image} alt={t(activeArticle.title)} />
              </div>

              <div className="modal-prose">
                {activeArticle.content.map((paragraph, idx) => (
                  <p key={idx}>{t(paragraph)}</p>
                ))}
              </div>

              <div className="modal-foot">
                <p className="eyebrow">{t("Terrace Journal /")} {t(activeArticle.category)}</p>
                <Link href="/shop" className="primary-button" onClick={() => setActiveArticle(null)}>
                  {t("Shop the archive")} <ArrowUpRight size={16} />
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
    </PageEntrance>
  );
}
