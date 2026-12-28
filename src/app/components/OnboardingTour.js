import React from 'react';
import Portal from './core/portal/Portal';
import * as styles from './OnboardingTour.module.css';

export const ONBOARDING_STEPS = [
  {
    id: 'flight-mode',
    selectors: ['[data-tour="flight-mode"]'],
    title: 'Interactive Chunk Map',
    description:
      'Switch between Raw Flight, Resolved, and Chunk Map to visualize how RSC chunks flow from Server to Client and spot payload bottlenecks.',
    placement: 'bottom',
  },
  {
    id: 'mcp',
    selectors: ['[data-tour="mcp"]'],
    title: 'Local MCP Bridge',
    description:
      'Connect Claude Code, Cursor, Codex, or Windsurf directly to your open Next.js tabs locally (read-only) so your AI can audit payloads.',
    placement: 'bottom',
  },
  {
    id: 'tree-subtabs',
    selectors: ['[data-tour="tree-subtabs"]', '[data-tour="sidebar-tabs"]'],
    title: 'Explore Payload & Client Modules',
    description:
      'Switch between Payload (treemap & heaviest chunks) and Client Modules (RSC boundaries) — click any item to jump straight to it in the JSON tree or Chunk Map.',
    placement: 'bottom',
  },
  {
    id: 'single-tab',
    selectors: ['[data-tour="single-tab-switcher"]', '[data-tour="single-tab"]'],
    title: 'Single-Tab Workspace',
    description:
      'Single-Tab Mode is enabled by default so you can switch between all inspected Next.js tabs from one Explorer window. You can toggle it or replay this tour anytime in the footer.',
    placement: 'bottom',
  },
];

const SPOTLIGHT_PADDING = 6;
const POPOVER_GAP = 12;
const VIEWPORT_MARGIN = 12;
const DEFAULT_POPOVER_WIDTH = 320;
const DEFAULT_POPOVER_HEIGHT = 180;

const findTargetElement = (selectors) => {
  if (typeof document === 'undefined' || !Array.isArray(selectors)) return null;
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el) {
      return el;
    }
  }
  return null;
};

const clamp = (value, min, max) => {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
};

const computePopoverLayout = (targetRect, popoverRect, preferredPlacement) => {
  const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800;
  const width = popoverRect?.width || DEFAULT_POPOVER_WIDTH;
  const height = popoverRect?.height || DEFAULT_POPOVER_HEIGHT;

  if (!targetRect || (targetRect.width === 0 && targetRect.height === 0)) {
    return {
      top: Math.round(Math.max(VIEWPORT_MARGIN, (vh - height) / 2)),
      left: Math.round(Math.max(VIEWPORT_MARGIN, (vw - width) / 2)),
      placement: 'center',
    };
  }

  const paddedTop = targetRect.top - SPOTLIGHT_PADDING;
  const paddedBottom = targetRect.bottom + SPOTLIGHT_PADDING;
  const paddedLeft = targetRect.left - SPOTLIGHT_PADDING;
  const paddedRight = targetRect.right + SPOTLIGHT_PADDING;

  const spaceBelow = vh - paddedBottom - VIEWPORT_MARGIN;
  const spaceAbove = paddedTop - VIEWPORT_MARGIN;

  let placement = preferredPlacement || 'bottom';
  if (placement === 'bottom' && spaceBelow < height + POPOVER_GAP && spaceAbove > spaceBelow) {
    placement = 'top';
  } else if (placement === 'top' && spaceAbove < height + POPOVER_GAP && spaceBelow > spaceAbove) {
    placement = 'bottom';
  }

  const centerX = targetRect.left + targetRect.width / 2;
  const rawLeft = centerX - width / 2;
  const left = clamp(rawLeft, VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);

  let top;
  if (placement === 'top') {
    top = paddedTop - height - POPOVER_GAP;
  } else {
    top = paddedBottom + POPOVER_GAP;
  }
  top = clamp(top, VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);

  return {
    top: Math.round(top),
    left: Math.round(left),
    placement,
    spotlight: {
      top: Math.round(Math.max(2, paddedTop)),
      left: Math.round(Math.max(2, paddedLeft)),
      width: Math.round(Math.min(vw - 4, paddedRight - paddedLeft)),
      height: Math.round(Math.min(vh - 4, paddedBottom - paddedTop)),
    },
  };
};

function OnboardingTour({ open = false, onClose, steps = ONBOARDING_STEPS }) {
  const [stepIndex, setStepIndex] = React.useState(0);
  const [activeSteps, setActiveSteps] = React.useState([]);
  const [layout, setLayout] = React.useState(null);
  const popoverRef = React.useRef(null);
  const previousFocusRef = React.useRef(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (!open) {
      setActiveSteps([]);
      setLayout(null);
      return;
    }

    const available = steps.filter((step) => Boolean(findTargetElement(step.selectors)));
    setActiveSteps(available);
    setStepIndex(0);
  }, [open, steps]);

  const currentStep = activeSteps[stepIndex] || null;
  const totalSteps = activeSteps.length;
  const isFirst = stepIndex === 0;
  const isLast = totalSteps > 0 && stepIndex === totalSteps - 1;

  const measureCurrentStep = React.useCallback(() => {
    if (!open || !currentStep) return;
    const targetEl = findTargetElement(currentStep.selectors);
    if (!targetEl) {
      setLayout(computePopoverLayout(null, popoverRef.current?.getBoundingClientRect(), 'center'));
      return;
    }

    const targetRect = targetEl.getBoundingClientRect();
    const popoverRect = popoverRef.current?.getBoundingClientRect();
    setLayout(computePopoverLayout(targetRect, popoverRect, currentStep.placement));
  }, [open, currentStep]);

  React.useLayoutEffect(() => {
    if (!open || !currentStep) return undefined;

    measureCurrentStep();

    let rafId = null;
    const scheduleMeasure = () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          measureCurrentStep();
        });
      } else {
        measureCurrentStep();
      }
    };

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);
    return () => {
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [open, currentStep, measureCurrentStep]);

  React.useEffect(() => {
    if (open && currentStep) {
      if (!previousFocusRef.current) {
        previousFocusRef.current = document.activeElement;
      }
      popoverRef.current?.focus?.();
      return undefined;
    }

    if (!open && previousFocusRef.current) {
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (typeof previous.focus === 'function' && document.contains(previous)) {
        previous.focus();
      }
    }
    return undefined;
  }, [open, currentStep]);

  const handleFinish = React.useCallback(() => {
    onCloseRef.current?.();
  }, []);

  const handleNext = React.useCallback(() => {
    if (isLast) {
      handleFinish();
      return;
    }
    setStepIndex((prev) => Math.min(prev + 1, totalSteps - 1));
  }, [isLast, totalSteps, handleFinish]);

  const handlePrev = React.useCallback(() => {
    setStepIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  React.useEffect(() => {
    if (!open || !currentStep) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        handleFinish();
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNext();
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, currentStep, handleFinish, handleNext, handlePrev]);

  if (!open || !currentStep) {
    return null;
  }

  const spotlight = layout?.spotlight;

  return (
    <Portal>
      <div className={styles.overlay} data-testid="onboarding-tour-overlay">
        <div
          className={styles.backdrop}
          onClick={handleFinish}
          aria-hidden="true"
          data-testid="onboarding-tour-backdrop"
        />

        {spotlight && (
          <div
            className={styles.spotlight}
            aria-hidden="true"
            style={{
              top: `${spotlight.top}px`,
              left: `${spotlight.left}px`,
              width: `${spotlight.width}px`,
              height: `${spotlight.height}px`,
            }}
          />
        )}

        <div
          ref={popoverRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-tour-title"
          aria-describedby="onboarding-tour-desc"
          tabIndex={-1}
          className={styles.card}
          style={
            layout
              ? {
                  top: `${layout.top}px`,
                  left: `${layout.left}px`,
                }
              : undefined
          }
        >
          <div className={styles.header}>
            <span className={styles.step}>
              {stepIndex + 1} / {totalSteps}
            </span>
            <button
              type="button"
              className={styles.skip}
              onClick={handleFinish}
              aria-label="Skip feature tour"
            >
              Skip
            </button>
          </div>

          <h2 id="onboarding-tour-title" className={styles.title}>
            {currentStep.title}
          </h2>
          <p id="onboarding-tour-desc" className={styles.description}>
            {currentStep.description}
          </p>

          <div className={styles.footer}>
            <div className={styles.dots} role="tablist" aria-label="Tour steps">
              {activeSteps.map((step, index) => (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={index === stepIndex}
                  aria-label={`Step ${index + 1}: ${step.title}`}
                  className={`${styles.dot} ${index === stepIndex ? styles['dot-active'] : ''}`}
                  onClick={() => setStepIndex(index)}
                />
              ))}
            </div>

            <div className={styles.actions}>
              {!isFirst && (
                <button type="button" className={styles['btn-secondary']} onClick={handlePrev}>
                  Back
                </button>
              )}
              <button type="button" className={styles['btn-primary']} onClick={handleNext}>
                {isLast ? 'Done' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}

export default OnboardingTour;
