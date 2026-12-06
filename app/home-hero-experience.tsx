'use client';

import { currentWebsiteScale } from '../lib/website-canvas';
import { attachHomeStorySwipe } from '../lib/home-story-swipe';
import { attachHomeStoryScroll } from '../lib/home-story-scroll';
import { homeStoryPositionCorrection, homeStoryScrollTravel } from '../lib/home-story-position';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type ComponentType,
} from 'react';
import HomeAssetPreview, { type QuestionKey } from './home-asset-preview';
import HomePartnerViews, { nextOpeningMessage, openingDescription, openingFrame, openingLength, openingStops } from './home-opening';
import styles from './page.module.css';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const FEATURE_START_INDEX = 3;
const OPENING_TAGLINES = [
  ['Asset Management Software', 'built for South Africa.'],
  ['South Africa’s assets.', 'Digitised, valued and managed.'],
] as const;
const FIRST_TAGLINE_LENGTH = OPENING_TAGLINES[0].join('').length;
const TOTAL_TAGLINE_LENGTH = OPENING_TAGLINES.reduce((total, lines) => total + lines.join('').length, 0);
const TAGLINE_TYPE_DELAY_MS = 45;
const TAGLINE_HOLD_MS = 1800;

// Leave time to read both feature paragraphs before the next automatic card.
export const HERO_FEATURE_DURATION_MS = 10000;

export const HERO_STAGES: readonly QuestionKey[] = [
  'worth',
  'have',
  'manage',
  'cost',
  'attention',
];

export const HERO_STORY_STEPS = [
  'brand',
  'promise',
  'preview',
  ...HERO_STAGES,
] as const;

type StoryStep = (typeof HERO_STORY_STEPS)[number];

export type FeatureStory = {
  title: string;
  titleLines?: readonly [string, string];
  body: string;
  detail: string;
};

const STORY_DURATIONS: Readonly<Record<StoryStep, number>> = {
  brand: 9500,
  promise: 4800,
  preview: 3600,
  have: HERO_FEATURE_DURATION_MS,
  worth: HERO_FEATURE_DURATION_MS,
  cost: HERO_FEATURE_DURATION_MS,
  manage: HERO_FEATURE_DURATION_MS,
  attention: HERO_FEATURE_DURATION_MS,
};

const FEATURE_STORIES: Readonly<Record<QuestionKey, FeatureStory>> = {
  worth: {
    title: 'Add your assets.',
    body: 'Add your vehicles, machinery and equipment through Value My Asset or manually. Get an indicative estimate or enter a value you already have, then review it to make sure it makes sense for the asset.',
    detail: 'Save the asset to your register to start keeping its details, documents, maintenance and costs together. You can update its information as things change.',
  },
  have: {
    title: 'Follow their changing value.',
    body: 'Bring your assets together in a register that changes with them. Automatic depreciation reflects the passing of time, while updated usage helps adjust estimated values as assets work more.',
    detail: 'Keep photos, documents, serial numbers and key details connected to each asset. Group related assets, see their combined value and share a current record when you need it.',
  },
  manage: {
    title: 'Manage each asset in one place.',
    titleLines: ['Manage each asset', 'in one place.'],
    body: 'Update asset details, refresh values, record fuel and expenses, and set budgets from one place. Keep the supporting photos and documents with the asset they belong to.',
    detail: 'Access reports, share records, print a QR label or view the asset on a map. Prepare a Marketplace listing when it is time to sell.',
  },
  cost: {
    title: 'Know what ownership costs.',
    body: 'Understand the money going into each asset. Keep fuel, servicing, repairs and other expenses linked to the right asset, and compare spending with its budgets.',
    detail: 'Use fuel, maintenance and cost-of-ownership reports to review spending over time and build a clearer picture of what each asset costs to keep.',
  },
  attention: {
    title: 'Keep maintenance on track.',
    titleLines: ['Keep maintenance', 'on track.'],
    body: 'See what needs attention, what work has been completed and what is due next. Follow reported problems and maintenance updates directly on the asset record.',
    detail: 'Schedule services, use equipment-specific checklists and keep repair notes and maintenance history together. See who recorded the work and when it was done.',
  },
};

const clampStoryIndex = (index: number) =>
  Math.max(0, Math.min(HERO_STORY_STEPS.length - 1, index));

export type HomePreviewProps = {
  showRegister?: boolean;
  activeQuestion: QuestionKey;
  onQuestionChange: (question: QuestionKey, index: number) => void;
  onInteraction?: (source: 'pointer' | 'focus') => void;
};
export type HomeStoryVariant = {
  label: string;
  promise: readonly [string, string, string];
  description: string;
  features: Readonly<Record<QuestionKey, FeatureStory>>;
};

export default function HomeHeroExperience({ variant, Preview = HomeAssetPreview }: {
  variant?: HomeStoryVariant;
  Preview?: ComponentType<HomePreviewProps>;
} = {}) {
  const [storyStepIndex, setStoryStepIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);
  const [manualMessage, setManualMessage] = useState<number | null>(null);
  const openingCount = manualMessage === null ? typedCount : openingStops[manualMessage];
  const openingCountRef = useRef(openingCount);
  useEffect(() => { openingCountRef.current = openingCount; }, [openingCount]);
  const [staticPartnersOpen, setStaticPartnersOpen] = useState(false);
  const focusPartnerHeading = useRef(false);
  const [remainingMs, setRemainingMs] = useState(STORY_DURATIONS.brand);
  const clockRef = useRef({ step: 0, remaining: STORY_DURATIONS.brand });
  const [activeQuestion, setActiveQuestion] = useState<QuestionKey>('worth');
  const [canAutoplay, setCanAutoplay] = useState(false);
  const [isAutoplaying, setIsAutoplaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState(true);
  const [isHeroVisible, setIsHeroVisible] = useState(true);
  const [isDesktopStory, setIsDesktopStory] = useState(true);
  const [isManuallyControlled, setIsManuallyControlled] = useState(false);
  const [hasAutoplayFinished, setHasAutoplayFinished] = useState(false);
  const [isTourFinished, setIsTourFinished] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const storyGridRef = useRef<HTMLDivElement | null>(null);
  const assetMotionRef = useRef<HTMLDivElement | null>(null);
  const narrativeRef = useRef<HTMLElement | null>(null);
  const storyStepRef = useRef(0);
  const autoplayFinishedRef = useRef(false);
  const scrollFrameRef = useRef<number | null>(null);
  const scrollClaimRef = useRef(false);
  const alignedScrollRef = useRef<number | null>(null);

  const updateStoryStep = useCallback((nextIndex: number) => {
    const safeIndex = clampStoryIndex(nextIndex);
    if (safeIndex === 0 && storyStepRef.current !== 0) {
      setTypedCount(0);
      setManualMessage(variant ? null : openingStops.length - 1);
      focusPartnerHeading.current = false;
    }
    storyStepRef.current = safeIndex;
    setStoryStepIndex(safeIndex);
    setIsTourFinished(false);

    if (safeIndex >= FEATURE_START_INDEX) {
      const questionIndex = safeIndex - FEATURE_START_INDEX;
      setActiveQuestion(HERO_STAGES[questionIndex] ?? 'worth');
    } else {
      setActiveQuestion('worth');
    }
  }, [variant]);

  const finishAutoplay = useCallback(() => {
    autoplayFinishedRef.current = true;
    setHasAutoplayFinished(true);
    setIsAutoplaying(false);
    setIsPaused(false);
    setIsTourFinished(true);
    setRemainingMs(0);
  }, []);

  const claimManualControl = useCallback(() => {
    setIsManuallyControlled(true);
    setIsAutoplaying(false);
    setIsPaused(false);
  }, []);

  const alignStoryScroll = useCallback((index: number, fraction = 0.5) => {
    // Discard an older scroll frame before resuming the selected card.
    if (scrollFrameRef.current !== null) {
      window.cancelAnimationFrame(scrollFrameRef.current);
      scrollFrameRef.current = null;
    }
    scrollClaimRef.current = false;
    const section = sectionRef.current;
    const sticky = stickyRef.current;
    if (!isDesktopStory || !section || !sticky) return;
    const sectionRect = section.getBoundingClientRect();
    const stickyTop = (parseFloat(getComputedStyle(sticky).top) || 0) * currentWebsiteScale();
    const trackStart = window.scrollY + sectionRect.top - stickyTop;
    const travel = homeStoryScrollTravel(sectionRect.height - sticky.getBoundingClientRect().height, trackStart);
    const top = Math.max(0, trackStart + travel * ((index + fraction) / HERO_STORY_STEPS.length));
    alignedScrollRef.current = top;
    window.scrollTo({ top, behavior: 'instant' });
  }, [isDesktopStory]);

  useEffect(() => {
    const reducedMotionMedia = window.matchMedia(REDUCED_MOTION_QUERY);

    const syncStoryCapability = () => {
      const supportsStory = !reducedMotionMedia.matches;
      setCanAutoplay(supportsStory);
      setIsDesktopStory(supportsStory);

      if (!supportsStory) {
        setIsAutoplaying(false);
        setIsManuallyControlled(true);
        updateStoryStep(FEATURE_START_INDEX);
      }
    };

    syncStoryCapability();
    reducedMotionMedia.addEventListener('change', syncStoryCapability);

    return () => {
      reducedMotionMedia.removeEventListener('change', syncStoryCapability);
    };
  }, [updateStoryStep]);

  useEffect(() => {
    const syncVisibility = () => setIsPageVisible(!document.hidden);

    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);

    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || !('IntersectionObserver' in window)) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => setIsHeroVisible(entry?.isIntersecting ?? true),
      { threshold: 0.12 },
    );

    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const storyStep = HERO_STORY_STEPS[storyStepIndex] ?? HERO_STORY_STEPS[0];
    if (clockRef.current.step !== storyStepIndex) {
      clockRef.current = { step: storyStepIndex, remaining: STORY_DURATIONS[storyStep] };
      setRemainingMs(clockRef.current.remaining);
    }
    if (
      (!variant && storyStepIndex === 0) ||
      !canAutoplay ||
      !isPageVisible ||
      !isHeroVisible ||
      isPaused ||
      isManuallyControlled ||
      hasAutoplayFinished
    ) {
      setIsAutoplaying(false);
      return undefined;
    }

    setIsAutoplaying(true);
    const deadline = performance.now() + clockRef.current.remaining;
    const tick = () => setRemainingMs(Math.max(0, deadline - performance.now()));
    tick();
    const countdown = window.setInterval(tick, 100);

    const timer = window.setTimeout(() => {
      if (autoplayFinishedRef.current) return;

      if (storyStepIndex >= HERO_STORY_STEPS.length - 1) {
        finishAutoplay();
        return;
      }

      updateStoryStep(storyStepIndex + 1);
    }, clockRef.current.remaining);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(countdown);
      clockRef.current.remaining = Math.max(0, deadline - performance.now());
    };
  }, [
    variant,
    canAutoplay,
    finishAutoplay,
    hasAutoplayFinished,
    isManuallyControlled,
    isHeroVisible,
    isPageVisible,
    isPaused,
    storyStepIndex,
    updateStoryStep,
  ]);

  useEffect(() => {
    if (!isDesktopStory) return undefined;

    let positionCorrection = 0;
    const scheduleStorySync = (claimControl: boolean) => {
      if (claimControl) autoplayFinishedRef.current = true;
      scrollClaimRef.current = scrollClaimRef.current || claimControl;
      if (scrollFrameRef.current !== null) return;

      scrollFrameRef.current = window.requestAnimationFrame(() => {
        scrollFrameRef.current = null;

        const shouldClaimControl = scrollClaimRef.current;
        scrollClaimRef.current = false;

        const section = sectionRef.current;
        const sticky = stickyRef.current;
        if (!section || !sticky) return;

        const currentScrollY = window.scrollY;
        const sectionRect = section.getBoundingClientRect();
        const stickyRect = sticky.getBoundingClientRect();
        const sectionTop = currentScrollY + sectionRect.top;
        const stickyTop =
          (Number.parseFloat(window.getComputedStyle(sticky).top) || 0) * currentWebsiteScale();
        const trackStart = sectionTop - stickyTop;
        // Use rendered geometry rather than offsetHeight. CSS `zoom` changes
        // the physical scroll distance but offsetHeight remains unzoomed,
        // which otherwise makes later story stages unreachable when zoomed
        // out and finish too early when zoomed in.
        const trackTravel = Math.max(
          1,
          sectionRect.height - stickyRect.height,
        );
        const localScroll = Math.max(
          0,
          Math.min(trackTravel, currentScrollY - trackStart),
        );
        // Native sticky can lose its viewport attachment inside CSS zoom.
        // Repair only the missing displacement; healthy sticky remains untouched.
        positionCorrection = homeStoryPositionCorrection(
          sectionRect.top, trackTravel, stickyTop, stickyRect.top,
          positionCorrection, currentWebsiteScale(),
        );
        sticky.style.translate = positionCorrection ? `0 ${positionCorrection}px` : '';
        const scrollTravel = homeStoryScrollTravel(trackTravel, trackStart);
        const progress = Math.min(1, localScroll / scrollTravel);
        const nextIndex = clampStoryIndex(
          Math.floor(progress * HERO_STORY_STEPS.length),
        );

        if (nextIndex !== storyStepRef.current) updateStoryStep(nextIndex);

        if (shouldClaimControl) {
          if (!variant && nextIndex === 0) {
            const fraction = progress * HERO_STORY_STEPS.length;
            setManualMessage(Math.min(openingStops.length - 1, Math.floor(fraction * openingStops.length)));
          }
          setHasAutoplayFinished(true);
          setIsManuallyControlled(true);
          setIsPaused(false);
          setIsAutoplaying(false);
        }
      });
    };

    const handleScroll = () => {
      const alignedTop = alignedScrollRef.current;
      alignedScrollRef.current = null;
      scheduleStorySync(!(alignedTop !== null && Math.abs(window.scrollY - alignedTop) < 2));
    };
    const handleResize = () => {
      if (autoplayFinishedRef.current || window.scrollY > 4) {
        scheduleStorySync(window.scrollY > 4);
      }
    };
    const handlePageShow = () => scheduleStorySync(window.scrollY > 4);

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    window.addEventListener('aim4price:canvas-geometry', handleResize);
    window.addEventListener('pageshow', handlePageShow);

    if (window.scrollY > 4) scheduleStorySync(true);

    return () => {
      if (stickyRef.current) stickyRef.current.style.translate = '';
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('aim4price:canvas-geometry', handleResize);
      window.removeEventListener('pageshow', handlePageShow);
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      scrollClaimRef.current = false;
    };
  }, [isDesktopStory, updateStoryStep, variant]);

  useEffect(() => {
    const storyGrid = storyGridRef.current;
    const assetMotion = assetMotionRef.current;
    if (!storyGrid || !assetMotion) return undefined;

    const measureAssetShift = () => {
      assetMotion.style.setProperty('--asset-stage-shift-x', `${-assetMotion.offsetLeft}px`);
      const narrative = narrativeRef.current;
      if (narrative) {
        const inset = parseFloat(getComputedStyle(narrative).getPropertyValue('--feature-copy-inset'));
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        narrative.style.setProperty('--narrative-stage-shift-x', `${-narrative.offsetLeft + inset * rem}px`);
      }
    };

    measureAssetShift();
    window.addEventListener('resize', measureAssetShift);

    return () => window.removeEventListener('resize', measureAssetShift);
  }, [isDesktopStory, storyStepIndex]);

  const inOpening = useCallback(() =>
    !variant && isDesktopStory && storyStepRef.current === 0, [variant, isDesktopStory]);

  const stepStory = useCallback((direction: -1 | 1) => {
    if (!sectionRef.current) return;
    autoplayFinishedRef.current = true;
    setHasAutoplayFinished(true);
    claimManualControl();

    if (inOpening()) {
      const message = nextOpeningMessage(openingCountRef.current, direction);
      if (message >= 0) {
        openingCountRef.current = openingStops[message];
        setManualMessage(message);
        alignStoryScroll(0, (message + 0.5) / openingStops.length);
        return;
      }
      if (direction === -1) return;
    }

    const next = Math.max(isDesktopStory ? 0 : FEATURE_START_INDEX,
      clampStoryIndex(storyStepRef.current + direction));
    updateStoryStep(next);
    const lastMessage = (openingStops.length - 0.5) / openingStops.length;
    alignStoryScroll(next, next === 0 && !variant ? lastMessage : 0.5);
  }, [alignStoryScroll, claimManualControl, inOpening, isDesktopStory, updateStoryStep, variant]);

  useEffect(() => {
    const sticky = stickyRef.current;
    if (sticky) return attachHomeStorySwipe(sticky, stepStory);
  }, [stepStory]);

  useEffect(() => {
    const sticky = stickyRef.current;
    if (!sticky || !isDesktopStory) return;
    const canStep = (direction: -1 | 1) => {
      if (document.querySelector('dialog[open]')) return false;
      if (inOpening() && direction === -1) return nextOpeningMessage(openingCountRef.current, -1) >= 0;
      const next = storyStepRef.current + direction;
      return next >= 0 && next < HERO_STORY_STEPS.length;
    };
    const detachScroll = attachHomeStoryScroll(sticky, canStep, stepStory, inOpening);
    const handleOpeningKey = (event: KeyboardEvent) => {
      if (!inOpening() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target !== document.body && target !== document.documentElement &&
          !(target instanceof HTMLElement && sticky.contains(target) && target.matches('button'))) return;
      let direction: -1 | 1;
      if (event.key === 'ArrowDown' || event.key === 'PageDown') direction = 1;
      else if (event.key === 'ArrowUp' || event.key === 'PageUp') direction = -1;
      else return;
      if (!canStep(direction)) return;
      event.preventDefault();
      if (!event.repeat) stepStory(direction);
    };
    window.addEventListener('keydown', handleOpeningKey);
    return () => {
      detachScroll();
      window.removeEventListener('keydown', handleOpeningKey);
    };
  }, [inOpening, isDesktopStory, stepStory]);

  useEffect(() => {
    const length = variant ? TOTAL_TAGLINE_LENGTH : openingLength;
    if (manualMessage !== null || !canAutoplay || storyStepIndex !== 0 || isPaused || !isPageVisible || !isHeroVisible || typedCount >= length) return;
    const delay = !variant ? openingFrame(typedCount).delay
      : typedCount === 0 ? 250
      : typedCount === FIRST_TAGLINE_LENGTH ? TAGLINE_HOLD_MS
      : TAGLINE_TYPE_DELAY_MS;
    const timer = window.setTimeout(() => setTypedCount((count) => Math.min(count + 1, length)), delay);
    return () => window.clearTimeout(timer);
  }, [variant, canAutoplay, storyStepIndex, isPaused, isPageVisible, isHeroVisible, typedCount, manualMessage]);

  const startStory = () => {
    alignStoryScroll(canAutoplay ? 1 : FEATURE_START_INDEX);
    autoplayFinishedRef.current = false;
    setHasAutoplayFinished(false);
    setIsManuallyControlled(false);
    setIsPaused(false);
    updateStoryStep(canAutoplay ? 1 : FEATURE_START_INDEX);
  };

  const openPartners = () => {
    if (isDesktopStory && openingCount < openingLength) return;
    focusPartnerHeading.current = true;
    if (!isDesktopStory) {
      setStaticPartnersOpen(true);
      return;
    }
    claimManualControl();
    alignStoryScroll(1);
    updateStoryStep(1);
  };

  const toggleFeaturePlayback = () => {
    if (isAutoplaying) {
      setIsPaused(true);
      return;
    }
    alignStoryScroll(storyStepRef.current);
    autoplayFinishedRef.current = false;
    setHasAutoplayFinished(false);
    setIsManuallyControlled(false);
    setIsPaused(false);
  };

  const handleQuestionChange = (question: QuestionKey, index: number) => {
    claimManualControl();
    if (isTourFinished) {
      clockRef.current.remaining = HERO_FEATURE_DURATION_MS;
      setRemainingMs(HERO_FEATURE_DURATION_MS);
    }
    setActiveQuestion(question);
    updateStoryStep(FEATURE_START_INDEX + index);
    alignStoryScroll(FEATURE_START_INDEX + index);
  };

  const handlePreviewInteraction = (source: 'pointer' | 'focus') => {
    if (source === 'focus') claimManualControl();
  };

  const handleScrollCue = () => {
    const section = sectionRef.current;
    const sticky = stickyRef.current;
    if (!section || !sticky) return;

    if (inOpening()) {
      stepStory(1);
      return;
    }
    if (!variant && storyStepRef.current === 1) {
      alignStoryScroll(2);
      updateStoryStep(2);
      autoplayFinishedRef.current = false;
      setHasAutoplayFinished(false);
      setIsManuallyControlled(false);
      setIsPaused(false);
      return;
    }
    claimManualControl();
    const stickyTop = (parseFloat(getComputedStyle(sticky).top) || 0) * currentWebsiteScale();
    const trackStart = window.scrollY + section.getBoundingClientRect().top - stickyTop;
    const travel = homeStoryScrollTravel(section.getBoundingClientRect().height - sticky.getBoundingClientRect().height, trackStart);
    window.scrollTo({
      top: Math.max(0, trackStart + travel * (1.25 / HERO_STORY_STEPS.length)),
      behavior: 'smooth',
    });
  };

  const handleRoleSkip = () => {
    claimManualControl();
  };

  const handleStoryFocus = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-story-pause-control], [data-story-start], [data-feature-playback]')) return;

    claimManualControl();
  };

  const taglineIndex = typedCount > FIRST_TAGLINE_LENGTH ? 1 : 0;
  const frame = openingFrame(openingCount);
  const openingTagline = variant ? OPENING_TAGLINES[taglineIndex] : frame.rows;
  const taglineTypedCount = variant ? typedCount - (taglineIndex === 1 ? FIRST_TAGLINE_LENGTH : 0) : frame.visible;
  const storyStep = HERO_STORY_STEPS[storyStepIndex] ?? HERO_STORY_STEPS[0];
  const storyMode =
    storyStepIndex < 2 ? 'opening' : storyStepIndex === 2 ? 'preview' : 'features';

  const showPartners = !variant && (isDesktopStory ? storyStepIndex === 1 : staticPartnersOpen);
  const openingReady = !isDesktopStory || openingCount >= openingLength;

  return (
    <section
      ref={sectionRef}
      className={styles.heroSection}
      aria-labelledby="home-hero-title"
      data-story-step={storyStep}
      data-partner-views={showPartners || undefined}
      data-motion-paused={isPaused ? 'true' : 'false'}
      data-story-mode={storyMode}
      data-active-question={activeQuestion}
      data-card-side={activeQuestion === 'have' || activeQuestion === 'cost' ? 'right' : 'left'}
      data-autoplay={
        isAutoplaying && storyStepIndex >= FEATURE_START_INDEX ? 'true' : 'false'
      }
    >
      <h1 id="home-hero-title" className={styles.heroA11yTitle}>
        {variant ? `atASSET for ${variant.label}` : 'atASSET asset management software built for South Africa'}
      </h1>

      <div className={styles.heroStory}>
        <div
          ref={stickyRef}
          className={[styles.heroMedia, styles.heroSticky].join(' ')}
        >
          <div className={styles.shell}>
            <div
              ref={storyGridRef}
              className={styles.storyHeroGrid}
              onFocusCapture={handleStoryFocus}
            >
              {showPartners ? (
                <HomePartnerViews focusHeading={focusPartnerHeading.current} />
              ) : (
                <>
                  <div className={styles.heroCopyDeck}>
                    {!variant && (storyStep === 'brand' || !isDesktopStory) ? (
                      <p className={styles.heroA11yTitle}>{openingDescription}</p>
                    ) : null}
                    <div
                      className={[styles.storyCopyLayer, styles.heroBrandCopy].join(' ')}
                      aria-hidden="true"
                    >
                      <p className={styles.heroBrandTitle}>
                        <span>
                          {variant ? 'atASSET' : (
                            <><span className={styles.wordmarkAt}>at</span><span className={styles.wordmarkAsset}>ASSET</span></>
                          )}
                          <span className={styles.openingProgress} aria-hidden="true">
                            {!variant ? (
                              <span className={styles.rotatingProgressFill}
                                style={{ transform: `scaleX(${openingReady ? 1 : openingCount / openingLength})` }} />
                            ) : isDesktopStory && storyStep === 'brand' && isAutoplaying &&
                              !isPaused && !isManuallyControlled && !hasAutoplayFinished &&
                              isHeroVisible && isPageVisible ? (
                              <span className={styles.openingProgressFill} style={{ animationDuration: `${STORY_DURATIONS.brand}ms` }} />
                            ) : null}
                          </span>
                        </span>
                        {openingTagline.map((line, lineIndex) => (
                          <span key={line} className={styles.typedLine}>
                            <span className={styles.typedReserve}>{line || '\u00a0'}</span>
                            <span className={styles.typedText}>{isDesktopStory
                              ? line.slice(0, Math.max(0, taglineTypedCount - (lineIndex ? openingTagline[0].length : 0)))
                              : line}</span>
                          </span>
                        ))}
                      </p>
                    </div>

                    <div
                      className={[styles.storyCopyLayer, styles.heroPromiseCopy].join(' ')}
                      aria-hidden={storyStepIndex !== 1 && storyStepIndex !== 2}
                    >
                      <p className={styles.heroPromiseTitle}>
                        {(variant?.promise ?? ['Know what you own.', 'Know what it’s worth.', 'Know what it costs.']).map(line => <span key={line}>{line}</span>)}
                      </p>

                      <p className={styles.heroPromiseText}>
                        {variant?.description ?? 'Manage your vehicles, machinery and equipment in one place. Keep asset details, estimated values, documents, maintenance, budgets and costs connected to individual assets.'}
                      </p>

                      <div className={styles.heroActions}>
                        {variant ? <button type="button" className={styles.primaryCta} onClick={() => handleQuestionChange('worth', 0)}>Explore features</button> : (<a
                          href="#choose-role"
                          className={styles.primaryCta}
                          onClick={handleRoleSkip}
                        >
                          Get started
                        </a>)}
                        <Link href="/valuation" className={styles.secondaryCta}>
                          Value my asset
                        </Link>
                      </div>
                    </div>
                  </div>

                  <button type="button" className={styles.storyHeroLogo} data-story-start
                    disabled={!variant && !openingReady}
                    aria-label={variant ? 'Start homepage animation' : 'Explore the views'}
                    onClick={variant ? startStory : openPartners}>
                    <svg className={styles.storyHeroLogoImage} viewBox="0 0 300 299" aria-hidden="true" focusable="false">
                      <defs>
                        <mask id="home-brand-cutout" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="299">
                          <image href="/brand/atasset-icon-inverse.png" width="300" height="299" />
                        </mask>
                      </defs>
                      <rect width="300" height="299" fill="currentColor" mask="url(#home-brand-cutout)" />
                    </svg>
                    {!variant && openingReady ? <span className={styles.exploreViewsCue}>Explore the views</span> : null}
                  </button>
                </>
              )}

              <div ref={assetMotionRef} className={styles.assetStageMotion}>
                {storyMode === 'features' && canAutoplay && !isTourFinished ? (
                  <div className={styles.featureCountdown} data-feature-countdown>
                    <span>{Math.ceil(remainingMs / 1000)}s {isAutoplaying ? 'remaining' : 'paused'}</span>
                    <span className={styles.featureCountdownTrack} aria-hidden="true">
                      <span style={{ transform: `scaleX(${remainingMs / HERO_FEATURE_DURATION_MS})` }} />
                    </span>
                    <button type="button" data-feature-playback onClick={toggleFeaturePlayback}
                      aria-label={isAutoplaying ? 'Pause card animation' : 'Play card animation'}>
                      {isAutoplaying ? 'Pause' : 'Play'}
                    </button>
                  </div>
                ) : null}
                <Preview
                  showRegister={storyStepIndex < FEATURE_START_INDEX}
                  activeQuestion={activeQuestion}
                  onQuestionChange={handleQuestionChange}
                  onInteraction={handlePreviewInteraction}
                />
              </div>

              <aside
                ref={narrativeRef}
                className={styles.featureNarrative}
                aria-label="What atASSET helps you do"
              >
                {HERO_STAGES.map((question) => {
                  const feature = (variant?.features ?? FEATURE_STORIES)[question];
                  const isActive = question === activeQuestion;

                  return (
                    <div
                      key={question}
                      className={styles.featureNarrativeLayer}
                      data-active={isActive ? 'true' : 'false'}
                      aria-hidden={!isActive || storyMode !== 'features'}
                    >
                      <p className={styles.featureNarrativeCount} aria-hidden="true">
                        <strong>{HERO_STAGES.indexOf(question) + 1}</strong>
                        <span>/ 5</span>
                      </p>
                      <h2 className={feature.titleLines ? styles.featureNarrativeFixedTitle : undefined}>
                        {feature.titleLines
                          ? <>{feature.titleLines[0]}<br />{feature.titleLines[1]}</>
                          : feature.title}
                      </h2>
                      <div className={styles.featureNarrativeCopy}>
                        <p>{feature.body}</p>
                        {feature.detail ? <p>{feature.detail}</p> : null}
                      </div>
                      {question === 'attention' && isActive && storyMode === 'features' ? (
                        <div className={styles.featureEndActions}>
                          {variant ? <button type="button" className={styles.primaryCta} onClick={() => handleQuestionChange('worth', 0)}>Explore features</button> : (<a href="#choose-role" className={styles.primaryCta} onClick={handleRoleSkip}>
                            Get started
                          </a>)}
                          {canAutoplay ? (
                            <button type="button" className={styles.secondaryCta} data-story-start onClick={startStory}>
                              Replay tour
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}


              </aside>

              <div className={styles.compactHeroActions}>
                {variant ? <button type="button" className={styles.primaryCta} onClick={() => handleQuestionChange('worth', 0)}>Explore features</button> : (<a
                  href="#choose-role"
                  className={styles.primaryCta}
                  onClick={handleRoleSkip}
                >
                  Get started
                </a>)}
                <Link href="/valuation" className={styles.secondaryCta}>
                  Value my asset
                </Link>
              </div>

              {isDesktopStory &&
                (variant || storyStep !== 'brand' || !openingReady) &&
                !isManuallyControlled &&
                !hasAutoplayFinished ? (
                <button
                  type="button"
                  className={styles.storyPauseControl}
                  data-story-pause-control
                  aria-pressed={isPaused}
                  onClick={() => setIsPaused((current) => !current)}
                >
                  {isPaused ? 'Continue animation' : 'Pause animation'}
                </button>
              ) : null}
            </div>
          </div>
          {isDesktopStory && (storyStep === 'brand' || (!variant && storyStep === 'promise')) ? (
            <button
              type="button"
              className={styles.storyScrollCue}
              aria-label="Scroll down to explore atASSET"
              onClick={handleScrollCue}
            >
              <span className={styles.scrollCueLabel}>Scroll to explore</span>
              <svg width="30" height="48" viewBox="0 0 30 48" fill="none" aria-hidden="true">
                <rect x="3" y="2" width="24" height="44" rx="12" stroke="currentColor" strokeWidth="2" />
                <path className={styles.scrollMouseWheel} d="M15 10v6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}

        </div>
      </div>
    </section>
  );
}
