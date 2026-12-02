"use client";

import { isEmailLogin } from '../../lib/team-access-policy';
import { adminAiReturnTo } from '../../lib/ai-connection/navigation';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';

import { money, type BillingPlan } from "../../lib/billing-shared";
import DropdownOverlay from '../../components/DropdownOverlay';
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { refreshCachedHeaderSession } from "../../lib/header-session-cache";
import { isMiddlemanAccountSubtype } from "../../lib/middleman-account";
import styles from "./page.module.css";

import { introducedByFields, introducedByOptions, type SignupIntroducedByOption } from '../../lib/signup-introducer-options';
import BusinessSignup from "../business/join/business-signup";
import { BUSINESS_SERVICE_OPTIONS, isBusinessService } from "../../lib/business-service-options";

import { PUBLIC_SIGNUP_OPTIONS, SIGNUP_ACCOUNT_SUBTYPE_OPTIONS, type PublicSignupAccountType, type SignupAccountSubtype } from "../../lib/account-type-options";

type Mode = "signup" | "login" | "forgot";
type SignupStep = 1 | 2 | 3;

type SignupProvince =
  | ""
  | "Eastern Cape"
  | "Free State"
  | "Gauteng"
  | "KwaZulu-Natal"
  | "Limpopo"
  | "Mpumalanga"
  | "Northern Cape"
  | "North West"
  | "Western Cape";
type NoticeTone = "success" | "error" | "info";

type SelectOption<T extends string> = {
  value: T;
  label: string;
};

type AuthNotice = {
  tone: NoticeTone;
  title: string;
  text: string;
} | null;

const SIGNUP_STEPS: ReadonlyArray<{ step: SignupStep; label: string }> = [
  { step: 1, label: "Workspace" },
  { step: 2, label: "Your details" },
  { step: 3, label: "Secure account" },
];

function SignupProgress({ currentStep }: { currentStep: SignupStep }) {
  return (
    <ol className={styles.signupProgress} aria-label="Account setup progress">
      {SIGNUP_STEPS.map(({ step, label }) => {
        const isCurrent = step === currentStep;
        const isComplete = step < currentStep;

        return (
          <li
            key={step}
            className={`${styles.signupProgressStep} ${
              isCurrent
                ? styles.signupProgressStepCurrent
                : isComplete
                  ? styles.signupProgressStepComplete
                  : ""
            }`}
            aria-current={isCurrent ? "step" : undefined}
          >
            <span aria-hidden="true">{isComplete ? "✓" : step}</span>
            <strong>{label}</strong>
          </li>
        );
      })}
    </ol>
  );
}

type SignupFormState = {
  accountType: PublicSignupAccountType;
  accountSubtype: SignupAccountSubtype;
  introducedByOption: SignupIntroducedByOption;
  introducedByName: string;
  province: SignupProvince;
  townCity: string;
  directoryParticipation: boolean;
  name: string;
  businessName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
};

type LoginFormState = {
  email: string;
  password: string;
  rememberMe: boolean;
};

type ForgotFormState = {
  email: string;
};

const AUTH_BASE_PATH = "/api/auth";
const POST_LOGIN_REDIRECT = "/asset-register";
const ADMIN_EMAIL = "aim4price@gmail.com";


const PROVINCE_OPTIONS: Array<SelectOption<Exclude<SignupProvince, "">>> = [
  { value: "Eastern Cape", label: "Eastern Cape" },
  { value: "Free State", label: "Free State" },
  { value: "Gauteng", label: "Gauteng" },
  { value: "KwaZulu-Natal", label: "KwaZulu-Natal" },
  { value: "Limpopo", label: "Limpopo" },
  { value: "Mpumalanga", label: "Mpumalanga" },
  { value: "Northern Cape", label: "Northern Cape" },
  { value: "North West", label: "North West" },
  { value: "Western Cape", label: "Western Cape" },
];

function CustomSelect<T extends string>({
  name,
  value,
  options,
  onChange,
  placeholder = "Select an option",
  ariaLabel,
}: {
  name: string;
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedOption = options.find((option) => option.value === value);
  const selectedIndex = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );
  const buttonId = `${name}-dropdown-button`;
  const listboxId = `${name}-dropdown-listbox`;

  const focusOption = (index: number) => {
    if (!options.length) {
      return;
    }

    const nextIndex = (index + options.length) % options.length;
    optionRefs.current[nextIndex]?.focus();
  };

  const openMenu = (focusIndex = selectedIndex) => {
    setIsOpen(true);
    window.requestAnimationFrame(() => focusOption(focusIndex));
  };

  const closeMenu = (restoreButtonFocus = false) => {
    setIsOpen(false);

    if (restoreButtonFocus) {
      buttonRef.current?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        rootRef.current &&
        !rootRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu(true);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleDocumentKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [isOpen]);

  const commitChange = (nextValue: T) => {
    onChange(nextValue);
    closeMenu(true);
  };

  const handleButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu(selectedIndex);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(selectedOption ? selectedIndex : options.length - 1);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();

      if (isOpen) {
        closeMenu();
      } else {
        openMenu(selectedIndex);
      }
    }
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    nextValue: T,
    optionIndex: number,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      commitChange(nextValue);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(optionIndex + 1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(optionIndex - 1);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      focusOption(options.length - 1);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    }

    if (event.key === "Tab") {
      closeMenu();
    }
  };

  return (
    <div
      ref={rootRef}
      className={`${styles.customSelect} ${isOpen ? styles.customSelectOpen : ""}`}
    >
      <input type="hidden" name={name} value={value} />
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        className={`${styles.customSelectButton} ${!selectedOption ? styles.customSelectPlaceholder : ""}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={
          ariaLabel
            ? `${ariaLabel}: ${selectedOption?.label ?? placeholder}`
            : undefined
        }
        onClick={() => {
          if (isOpen) {
            closeMenu();
          } else {
            openMenu(selectedIndex);
          }
        }}
        onKeyDown={handleButtonKeyDown}
      >
        <span className={styles.customSelectButtonCopy}>
          {selectedOption?.label ?? placeholder}
        </span>
        <span className={styles.customSelectChevron} aria-hidden="true" />
      </button>

      {isOpen ? (
        <DropdownOverlay
          id={listboxId}
          className={options.length>6 ? styles.longSelectMenu+' '+styles.customSelectMenu : styles.customSelectMenu}
          role="listbox"
          aria-labelledby={buttonId}
        >
          {options.map((option, optionIndex) => {
            const isSelected = option.value === value;

            return (
              <button
                key={option.value}
                ref={(element) => {
                  optionRefs.current[optionIndex] = element;
                }}
                type="button"
                role="option"
                tabIndex={
                  isSelected || (!selectedOption && optionIndex === 0) ? 0 : -1
                }
                aria-selected={isSelected}
                className={`${styles.customSelectOption} ${
                  isSelected ? styles.customSelectOptionSelected : ""
                }`}
                onClick={() => commitChange(option.value)}
                onKeyDown={(event) =>
                  handleOptionKeyDown(event, option.value, optionIndex)
                }
              >
                <span>{option.label}</span>
                {isSelected ? (
                  <span className={styles.customSelectCheck} aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </DropdownOverlay>
      ) : null}
    </div>
  );
}

function getDefaultSubtype(
  accountType: PublicSignupAccountType,
): SignupAccountSubtype {
  return SIGNUP_ACCOUNT_SUBTYPE_OPTIONS[accountType][0].value;
}

const signupDefaults: SignupFormState = {
  accountType: "owner",
  accountSubtype: "farmer",
  introducedByOption: "",
  introducedByName: "",
  province: "",
  townCity: "",
  directoryParticipation: false,
  name: "",
  businessName: "",
  phone: "",
  email: "",
  password: "",
  confirmPassword: "",
  acceptTerms: false,
};

const initialLoginState: LoginFormState = {
  email: "",
  password: "",
  rememberMe: true,
};

const initialForgotState: ForgotFormState = {
  email: "",
};

function getModeFromHash(hash: string): Mode {
  const normalized = hash.replace("#", "").toLowerCase();

  if (normalized === "login" || normalized === "forgot") {
    return normalized;
  }

  return "signup";
}

function getSignupAccountTypeFromSearch(
  search: string,
): PublicSignupAccountType | null {
  const type = new URLSearchParams(search).get("accountType");
  if (type === "business" || type === "dealer") return "business";
  return type === "owner" ? "owner" : null;
}

function getNestedRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

async function readResponsePayload(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return response.json().catch(() => null);
  }

  const text = await response.text().catch(() => "");
  return text.trim() ? { message: text } : null;
}

function extractErrorMessage(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) {
    return payload;
  }

  const record = getNestedRecord(payload);

  if (!record) {
    return null;
  }

  const errorRecord = getNestedRecord(record.error);
  const dataRecord = getNestedRecord(record.data);

  const candidates = [
    record.message,
    record.error,
    record.reason,
    errorRecord?.message,
    errorRecord?.error,
    dataRecord?.message,
    dataRecord?.error,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate;
    }
  }

  return null;
}

function extractRedirectUrl(payload: unknown): string | null {
  const record = getNestedRecord(payload);

  if (!record) {
    return null;
  }

  const dataRecord = getNestedRecord(record.data);
  const candidates = [
    record.url,
    record.redirectTo,
    record.redirectURL,
    record.location,
    dataRecord?.url,
    dataRecord?.redirectTo,
    dataRecord?.redirectURL,
    dataRecord?.location,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate;
    }
  }

  return null;
}

function getAbsoluteUrl(pathname: string) {
  if (typeof window === "undefined") {
    return pathname;
  }

  return new URL(pathname, window.location.origin).toString();
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function getSafeReturnTo(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("returnTo");
  return value && value.startsWith("/") && !value.startsWith("//") && !/[\\\x00-\x20]/.test(value) ? value : null;
}

function getCallbackUrl(email?: string, preferredPath?: string) {
  return getAbsoluteUrl(
    email && normalizeEmail(email) === ADMIN_EMAIL
      ? (adminAiReturnTo(preferredPath ?? getSafeReturnTo()) || "/admin")
      : (preferredPath ?? getSafeReturnTo() ?? POST_LOGIN_REDIRECT),
  );
}

function getResetPasswordUrl() {
  const returnTo = sharedEnquiryReturnTo(getSafeReturnTo());
  return getAbsoluteUrl("/reset-password" + (returnTo ? "?returnTo=" + encodeURIComponent(returnTo) : ""));
}

async function postAuth(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${AUTH_BASE_PATH}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(body),
  });

  const payload = await readResponsePayload(response);

  if (response.status === 404) {
    throw new Error(
      "Authentication backend not connected yet. Mount Better Auth at /api/auth and this page is ready.",
    );
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(payload) ??
        "Authentication request failed. Please try again.",
    );
  }

  return payload;
}

export default function AuthClient({businessSignup=false,initialBusinessType,initialEmail,returnTo,sender}:{sender?:string|null;businessSignup?:boolean;initialBusinessType?:string;initialEmail?:string;returnTo?:string|null} = {}) {
  const [createdBusinessEmail,setCreatedBusinessEmail]=useState('');
  const [verificationSent,setVerificationSent]=useState(false);
  async function sendBusinessVerification(email:string){
    await postAuth('/send-verification-email',{email,callbackURL:sharedEnquiryReturnTo(returnTo)||sharedEnquiryReturnTo(getSafeReturnTo())||(signupForm.accountType==='owner'?'/asset-register':'/business')});
    setVerificationSent(true);
  }
  const [terms,setTerms]=useState({trial_days:30,monthly_credits:500,version:0});
  const [billingPlans, setBillingPlans] = useState<BillingPlan[]>([]);
  const [billingHeld,setBillingHeld]=useState(false);
  const [billingPricingError, setBillingPricingError] = useState("");
  const [billing, setBilling] = useState({name:"",email:"",address:"",accepted:false});
  useEffect(() => {
    let active=true;
    fetch('/api/billing/plans', {cache:'no-store'}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error);if(active){setBillingHeld(data.billingHeld===true);setBillingPlans(data.plans);if(data.terms)setTerms(data.terms);}}).catch(()=>{if(active)setBillingPricingError('Signup pricing could not be loaded. Refresh before creating an account.');});
    return()=>{active=false;};
  }, []);

  const [mode, setMode] = useState<Mode>("signup");
  const [signupStep, setSignupStep] = useState<SignupStep>(1);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const initialSignupState: SignupFormState = {
    ...signupDefaults,
    introducedByOption: sender ? 'sender' : '',
  };
  const [signupForm, setSignupForm] =
    useState<SignupFormState>(() => ({
      ...initialSignupState,
      ...(businessSignup ? {
        accountType: 'business' as const,
        accountSubtype: isBusinessService(initialBusinessType) ? initialBusinessType : BUSINESS_SERVICE_OPTIONS[0].value,
        email: initialEmail || '',
        directoryParticipation: true,
      } : {}),
    }));
  const [signupPlan,setSignupPlan] = useState<"free" | "paid" | null>(null);
  const [planKey,setPlanKey]=useState('');
  const offers=billingPlans.filter(plan=>plan.accountType===signupForm.accountType);
  const planOffer=offers.find(plan=>(plan.key??plan.accountType)===planKey)??offers.find(plan=>plan.interval==='monthly')??offers[0];
  const periodOffers=offers.filter(plan=>plan.interval===planOffer?.interval);
  const periods=(['monthly','annual','once'] as const).filter(period=>offers.some(plan=>plan.interval===period));

  function choosePeriod(period: BillingPlan['interval']) {
    const candidates=offers.filter(plan=>plan.interval===period);
    const tier=(plan: BillingPlan)=>plan.key?.replace(/-(monthly|annual)$/,'')??plan.accountType;
    const next=candidates.find(plan=>planOffer && tier(plan)===tier(planOffer))??candidates[0];
    if(next)setPlanKey(next.key??next.accountType);
  }
  const accountAccess = signupPlan === 'paid' ? 'desktop' : signupForm.accountType === 'owner' ? 'trial' : 'free';
  const [loginForm, setLoginForm] = useState<LoginFormState>(initialLoginState);
  const [forgotForm, setForgotForm] =
    useState<ForgotFormState>(initialForgotState);
  const [notice, setNotice] = useState<AuthNotice>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const signupFlowRef = useRef<HTMLDivElement | null>(null);
  const signupPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const requestedAccountType = getSignupAccountTypeFromSearch(
      window.location.search,
    );

    const requestedOffer=new URLSearchParams(window.location.search).get('offer');
    if(requestedOffer==='free' && requestedAccountType==='business') setSignupPlan('free');
    if(requestedOffer && /^(owner-band-[123]|business-standard)-(monthly|annual)$/.test(requestedOffer)){
      setPlanKey(requestedOffer);setSignupPlan('paid');
    }
    if (requestedAccountType) {
      setSignupForm((current) => ({
        ...current,
        accountType: requestedAccountType,
        accountSubtype: getDefaultSubtype(requestedAccountType),
      }));
    }

    const syncModeFromHash = () => {
      const nextMode = getModeFromHash(window.location.hash);
      setMode(nextMode);
      if (nextMode === "signup") {
        setSignupStep(1);
      }
      setNotice(null);
    };

    syncModeFromHash();
    const url = new URL(window.location.href);
    if (url.searchParams.get("passwordReset") === "complete" && getModeFromHash(url.hash) === "login") {
      setNotice({ tone: "success", title: "Password reset", text: "Sign in with your new password." });
      url.searchParams.delete("passwordReset");
      window.history.replaceState(window.history.state, "", url);
    }
    window.addEventListener("hashchange", syncModeFromHash);

    return () => window.removeEventListener("hashchange", syncModeFromHash);
  }, []);

  const copy = useMemo(() => {
    if (mode === "signup") {
      return {
        title: "Create your account",
        text: "Create the workspace that matches how you use Aim4price.",
        action: "Create account",
        footer: "Already have an account?",
        footerAction: "Log in",
      };
    }

    if (mode === "forgot") {
      return {
        title: "Reset your password",
        text: "Enter your account email and Aim4price will send a reset link if the account exists.",
        action: "Send reset email",
        footer: "Remembered your password?",
        footerAction: "Back to login",
      };
    }

    return {
      title: "Welcome back",
      text: "Log in to access your Aim4price account and workspace.",
      action: "Log in",
      footer: "Need an account?",
      footerAction: "Create one",
    };
  }, [mode]);

  const updateHashAndMode = (nextMode: Mode) => {
    if (isSubmitting) {
      return;
    }

    setMode(nextMode);
    setNotice(null);

    if (nextMode === "signup") {
      setSignupStep(1);
    }

    if (typeof window !== "undefined") {
      const nextHash = `#${nextMode}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    }
  };

  const scrollSignupFlowIntoView = () => {
    if (typeof window === "undefined") {
      return;
    }

    window.requestAnimationFrame(() => {
      signupPanelRef.current?.focus({ preventScroll: true });
      signupFlowRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
  };

  const moveToSignupStep = (nextStep: SignupStep) => {
    setNotice(null);
    setSignupStep(nextStep);
    scrollSignupFlowIntoView();
  };

  const returnToSignupStep = (nextStep: SignupStep) => {
    setSignupStep(nextStep);
    scrollSignupFlowIntoView();
  };

  const validateSignupStep = (step: SignupStep) => {
    if (step === 3 && accountAccess === 'desktop' && (billingPricingError || (selectedBillingPlan && (!billing.accepted || !billing.address.trim())))) {
      setNotice({tone:"error",title:"Invoice details required",text:billingPricingError || "Add your billing address and accept the signup invoice price."});
      returnToSignupStep(3);return false;
    }
    const name = signupForm.name.trim();
    const phone = signupForm.phone.trim();
    const email = signupForm.email.trim();
    const introducedByName = signupForm.introducedByName.trim();
    const townCity = signupForm.townCity.trim();

    if (step === 1) {
      if (!signupPlan || (signupPlan === 'paid' && !planOffer)) {
        setNotice({tone:'error',title:'Choose how to start',text:'Select a free or paid plan to continue.'});
        return false;
      }
      return true;
    }

    if (step === 2) {
      if(signupForm.accountType==='business'&&!signupForm.businessName.trim()){
        setNotice({tone:'error',title:'Business name required',text:'Enter your business name before continuing.'});return false;
      }
      if (!name || !phone) {
        setNotice({
          tone: "error",
          title: "Missing details",
          text: "Add your full name and contact number before continuing.",
        });
        return false;
      }

      if (!signupForm.introducedByOption) {
        setNotice({
          tone: "error",
          title: "Introduced by required",
          text: "Select who introduced you to Aim4price before continuing.",
        });
        return false;
      }

      if (signupForm.introducedByOption === "other" && !introducedByName) {
        setNotice({
          tone: "error",
          title: "Introduced by name required",
          text: "Enter the name or source that introduced you to Aim4price.",
        });
        return false;
      }

      if (!signupForm.province) {
        setNotice({
          tone: "error",
          title: "Province required",
          text: "Select your province before continuing.",
        });
        return false;
      }

      if (!townCity) {
        setNotice({
          tone: "error",
          title: "Town or city required",
          text: "Add your town or city so Aim4price can keep local tools and results relevant.",
        });
        return false;
      }

      return true;
    }

    if (!email || !signupForm.password || !signupForm.confirmPassword) {
      setNotice({
        tone: "error",
        title: "Missing account details",
        text: "Complete your email and both password fields before creating your account.",
      });
      return false;
    }

    if (signupForm.password.length < 8) {
      setNotice({
        tone: "error",
        title: "Password too short",
        text: "Use at least 8 characters before continuing.",
      });
      return false;
    }

    if (signupForm.password !== signupForm.confirmPassword) {
      setNotice({
        tone: "error",
        title: "Passwords do not match",
        text: "Confirm the same password in both password fields.",
      });
      return false;
    }

    if (!signupForm.acceptTerms) {
      setNotice({
        tone: "error",
        title: "Terms required",
        text: "Accept the Terms of Service and acknowledge the Privacy Policy before continuing.",
      });
      return false;
    }

    return true;
  };

  const selectedBillingPlan = accountAccess === 'desktop' ? planOffer : undefined;
  useEffect(()=>{setBilling(current=>({...current,accepted:false}));},[selectedBillingPlan?.key,selectedBillingPlan?.accountType,selectedBillingPlan?.version]);

  const handleSignupSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    if (signupStep < 3) {
      if (validateSignupStep(signupStep)) {
        moveToSignupStep((signupStep + 1) as SignupStep);
      } else {
        scrollSignupFlowIntoView();
      }
      return;
    }

    for (const step of SIGNUP_STEPS.map(({ step }) => step)) {
      if (!validateSignupStep(step)) {
        returnToSignupStep(step);
        return;
      }
    }

    const name = signupForm.name.trim();
    const phone = signupForm.phone.trim();
    const email = signupForm.email.trim();
    const introducedByName = signupForm.introducedByName.trim();
    const province = signupForm.province;
    const townCity = signupForm.townCity.trim();

    setIsSubmitting(true);

    try {
      const payload = await postAuth("/sign-up/email", {
        name,
        email,
        password: signupForm.password,
        billingName: billing.name.trim() || name,
        billingEmail: billing.email.trim() || email,
        billingAddress: billing.address,
        billingAccepted: billing.accepted,
        ownerInvite: signupForm.accountType === "owner" ? new URLSearchParams(window.location.search).get("invite") : null,
        termsVersion:terms.version,
        signupPlan,
        planKey:selectedBillingPlan?.key,
        billingPlanVersion: selectedBillingPlan?.version,
        phone,
        businessName: signupForm.businessName.trim(),
        acceptedTerms: signupForm.acceptTerms,
        accountType: signupForm.accountType,
        accountSubtype: signupForm.accountSubtype,
        accountAccess,
        province,
        townCity,
        partnerDirectoryEnabled:
          signupForm.accountType === "business" &&
          signupForm.directoryParticipation,
        ...introducedByFields(signupForm.introducedByOption, introducedByName, sender),
        callbackURL: getCallbackUrl(email),
      });

      if(accountAccess !== 'desktop' || (signupForm.accountType==='owner' && new URLSearchParams(window.location.search).has('invite'))){
        setCreatedBusinessEmail(email);
        try{await sendBusinessVerification(email);}catch{
          setNotice({tone:'error',title:'Verification email not sent',text:'Your account was created. Please resend the verification email below.'});
        }
        return;
      }

      const redirectUrl = extractRedirectUrl(payload);

      setBilling({name:"",email:"",address:"",accepted:false});
      setSignupForm(initialSignupState);
      setSignupStep(1);
      setNotice({
        tone: "success",
        title: "Account created",
        text: "Your account has been created and is awaiting payment/admin approval. You will not be able to use protected pages until Aim4price activates the account.",
      });

      if (redirectUrl && typeof window !== "undefined") {
        window.setTimeout(() => {
          window.location.assign(redirectUrl);
        }, 350);
        return;
      }

      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          updateHashAndMode("login");
        }, 900);
      }
    } catch (error) {
      setNotice({
        tone: "error",
        title: "Unable to create account",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    const email = loginForm.email.trim();

    if (!email || !loginForm.password) {
      setNotice({
        tone: "error",
        title: "Missing information",
        text: "Enter your email address or username and password before logging in.",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      if (!isEmailLogin(email)) {
        const response = await fetch('/api/team-login', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: email, password: loginForm.password, rememberMe: loginForm.rememberMe }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to log in.');
        window.location.assign('/team');
        return;
      }
      const payload = await postAuth("/sign-in/email", {
        email,
        password: loginForm.password,
        rememberMe: loginForm.rememberMe,
        callbackURL: getCallbackUrl(email),
      });

      const authRedirectUrl = extractRedirectUrl(payload) ?? POST_LOGIN_REDIRECT;
      const authenticatedSession = await refreshCachedHeaderSession().catch(() => null);
      const isMiddlemanSession = authenticatedSession?.accountType === "dealer"
        && isMiddlemanAccountSubtype(authenticatedSession.accountSubtype);
      const partnerWorkspaceUrl = isMiddlemanSession
        ? getAbsoluteUrl("/my-showroom")
        : authenticatedSession?.accountType === "licensing"
          ? getAbsoluteUrl("/")
          : getAbsoluteUrl("/leads");
      const sharingHome = authenticatedSession?.accountType === "business" ? "/business"
        : authenticatedSession?.sharingPlan === "free" && authenticatedSession.accountType !== "owner" ? "/shared-enquiries"
        : null;
      const redirectUrl = sharingHome ? getAbsoluteUrl(sharedEnquiryReturnTo(getSafeReturnTo()) || sharingHome) :
        !getSafeReturnTo() &&
        normalizeEmail(email) !== ADMIN_EMAIL &&
        (authenticatedSession?.accountType === "dealer" ||
          authenticatedSession?.accountType === "licensing")
          ? partnerWorkspaceUrl
          : authRedirectUrl;

      setNotice({
        tone: "success",
        title: "Login successful",
        text: "Redirecting to your account area.",
      });

      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          window.location.assign(redirectUrl);
        }, 250);
      }
    } catch (error) {
      setNotice({
        tone: "error",
        title: "Unable to log in",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    const email = forgotForm.email.trim();

    if (!email) {
      setNotice({
        tone: "error",
        title: "Email required",
        text: "Enter the email address linked to the Aim4price account.",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      await postAuth("/request-password-reset", {
        email,
        redirectTo: getResetPasswordUrl(),
      });

      setForgotForm(initialForgotState);
      setNotice({
        tone: "success",
        title: "Reset email sent",
        text: "If the account exists, Aim4price has sent a password reset link to that email address.",
      });
    } catch (error) {
      setNotice({
        tone: "error",
        title: "Unable to send reset email",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (businessSignup && mode === 'signup') return <BusinessSignup sender={sender} returnTo={sharedEnquiryReturnTo(returnTo)||sharedEnquiryReturnTo(getSafeReturnTo())} initialEmail={initialEmail}/>;

  return (
    <main className={styles.page} data-public-photo="auth">
      <div className={`${styles.shell} ${mode === "signup" ? styles.signupShell : ""}`}>
        <div className={styles.topBar}>
          <Link href="/" className={styles.homeLink}>
            Back to home
          </Link>
        </div>

        <section className={styles.frame}>
          <section
            className={styles.authCard}
            aria-labelledby="auth-heading"
            aria-busy={isSubmitting}
          >
            <div className={styles.modeRail} aria-label="Authentication mode">
              <button
                type="button"
                onClick={() => updateHashAndMode("signup")}
                className={`${styles.modeButton} ${mode === "signup" ? styles.modeButtonActive : ""}`}
                aria-pressed={mode === "signup"}
              >
                Sign up
              </button>

              <button
                type="button"
                onClick={() => updateHashAndMode("login")}
                className={`${styles.modeButton} ${mode === "login" ? styles.modeButtonActive : ""}`}
                aria-pressed={mode === "login"}
              >
                Login
              </button>
            </div>

            <div className={styles.authHeader}>
              <h1 id="auth-heading" className={styles.authTitle}>
                {copy.title}
              </h1>
              <p className={styles.authText}>{copy.text}</p>
            </div>

            {notice && mode !== "signup" ? (
              <div
                className={`${styles.notice} ${
                  notice.tone === "success"
                    ? styles.noticeSuccess
                    : notice.tone === "info"
                      ? styles.noticeInfo
                      : styles.noticeError
                }`}
                role={notice.tone === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                <strong className={styles.noticeTitle}>{notice.title}</strong>
                <span className={styles.noticeText}>{notice.text}</span>
              </div>
            ) : null}

            {mode === "signup" && createdBusinessEmail ? (
              <section className={styles.signupStepCard} aria-live="polite">
                <h2>Check your email</h2>
                <p className={styles.authText}>{verificationSent?'We sent a verification link to':'Your account is registered with'} {createdBusinessEmail}. Verify your email to continue.</p>
                {notice&&<p role="alert">{notice.text}</p>}
                <div className={styles.signupFooter}>
                  <button type="button" className={styles.secondaryButton} disabled={isSubmitting} onClick={async()=>{setIsSubmitting(true);setNotice(null);try{await sendBusinessVerification(createdBusinessEmail);}catch{setNotice({tone:'error',title:'Unable to send email',text:'Please try resending the verification email.'});}finally{setIsSubmitting(false);}}}>{isSubmitting?'Sending…':'Resend verification email'}</button>
                  <a className={`${styles.primaryButton} ${styles.signupPrimaryButton}`} href={sharedEnquiryReturnTo(returnTo)||sharedEnquiryReturnTo(getSafeReturnTo())||(signupForm.accountType==='owner'?'/asset-register':'/business')}>Continue</a>
                </div>
              </section>
            ) : mode === "signup" ? (
              <form
                className={`${styles.form} ${styles.signupForm}`}
                onSubmit={handleSignupSubmit}
                noValidate
              >
                <div ref={signupFlowRef} className={styles.signupFlow}>
                  <p className={styles.signupIntro}>
                    Complete one short step at a time. Your account is created on the final step.
                  </p>
                  <SignupProgress currentStep={signupStep} />

                  {notice ? (
                    <div
                      className={`${styles.notice} ${styles.signupNotice} ${
                        notice.tone === "success"
                          ? styles.noticeSuccess
                          : notice.tone === "info"
                            ? styles.noticeInfo
                            : styles.noticeError
                      }`}
                      role={notice.tone === "error" ? "alert" : "status"}
                      aria-live="polite"
                    >
                      <strong className={styles.noticeTitle}>{notice.title}</strong>
                      <span className={styles.noticeText}>{notice.text}</span>
                    </div>
                  ) : null}

                  <div className={styles.signupWizardBody}>
                    {signupStep === 1 ? (
                      <section
                        ref={signupPanelRef}
                        tabIndex={-1}
                        className={`${styles.signupStepCard} ${styles.signupWizardPanel}`}
                        aria-labelledby="signup-step-workspace"
                      >
                        <div className={styles.signupStepHeader}>
                          <span className={styles.signupStepNumber}>1</span>
                          <div className={styles.signupStepCopy}>
                            <strong id="signup-step-workspace">Choose your workspace</strong>

                          </div>
                        </div>

                        <div className={`${styles.signupFieldGrid} ${styles.workspaceGrid}`}>
                          <div className={styles.field}>
                            <span className={styles.label}>Account type</span>
                            <CustomSelect
                              name="accountType"
                              ariaLabel="What would you like to use Aim4price for?"
                              value={signupForm.accountType}
                              options={PUBLIC_SIGNUP_OPTIONS}
                              onChange={(accountType) => {
                                setSignupPlan(null);setPlanKey('');
                                setSignupForm((current) => ({
                                  ...current,
                                  accountType,
                                  accountSubtype: getDefaultSubtype(accountType),
                                  directoryParticipation:
                                    accountType === "business" && !getSafeReturnTo()?.startsWith("/parts/join?"),
                                }));
                              }}
                            />
                            <small>{signupForm.accountType === 'owner' ? 'Value and manage your own assets.' : 'Use Business tools on your own or add staff with a paid plan.'}</small>
                          </div>

                          <div className={styles.field}>
                            <span className={styles.label}>
                              Your business or work
                            </span>
                            <CustomSelect
                              name="accountSubtype"
                              ariaLabel="Which best describes your work?"
                              value={signupForm.accountSubtype}
                              options={SIGNUP_ACCOUNT_SUBTYPE_OPTIONS[signupForm.accountType]}
                              onChange={(nextAccountSubtype) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  accountSubtype: nextAccountSubtype,
                                }))
                              }
                            />
                          </div>


                          <fieldset className={styles.planChoice}>
                            <legend className={styles.label}>How would you like to start?</legend>
                            <div className={styles.planChoices}>
                              {(['free','paid'] as const).map(choice => <label key={choice} className={styles.checkboxRow}>
                                <input type="radio" name="signupPlan" checked={signupPlan===choice} disabled={choice==='paid'&&!planOffer} onChange={()=>setSignupPlan(choice)} />
                                <span>{choice==='free' ? signupForm.accountType==='owner' ? terms.trial_days+'-day free trial' : 'Free · '+terms.monthly_credits+' credits per month' : planOffer ? 'Choose a paid plan' : billingPricingError || 'Paid plan unavailable'}</span>
                              </label>)}
                            </div>
                            {signupPlan==='paid' && planOffer && (
                              <div className={styles.paidOptions}>
                                <fieldset className={styles.billingPeriod}>
                                  <legend className={styles.label}>Billing frequency</legend>
                                  <div className={styles.periodSwitch}>
                                    {periods.map(period=>(
                                      <label key={period}>
                                        <input type="radio" name="billingFrequency" value={period}
                                          checked={planOffer.interval===period} onChange={()=>choosePeriod(period)} />
                                        <span>{period==='monthly'?'Monthly':period==='annual'?'Annual':'One-time'}</span>
                                      </label>
                                    ))}
                                  </div>
                                </fieldset>
                                <div className={styles.field}>
                                  <span className={styles.label}>Subscription plan</span>
                                  {periodOffers.length===1 ? (
                                    <strong className={styles.singlePlan}>{planOffer.description} · {money(planOffer.amountCents)}</strong>
                                  ) : (
                                    <CustomSelect name="subscriptionPlan" ariaLabel="Subscription plan"
                                      value={planOffer.key??planOffer.accountType}
                                      options={periodOffers.map(plan=>({value:plan.key??plan.accountType,label:plan.description+' · '+money(plan.amountCents)}))}
                                      onChange={setPlanKey} />
                                  )}
                                </div>
                              </div>
                            )}
                          </fieldset>
                          {signupForm.accountType === "business" ? (
                            <label className={`${styles.checkboxRow} ${styles.signupFieldWide} ${styles.directoryChoice}`}>
                              <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={signupForm.directoryParticipation}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    directoryParticipation: event.target.checked,
                                  }))
                                }
                              />
                              <span>Show my business in the partner directory. You can change this later.</span>
                            </label>
                          ) : null}
                        </div>
                      </section>
                    ) : null}

                    {signupStep === 2 ? (
                      <section
                        ref={signupPanelRef}
                        tabIndex={-1}
                        className={`${styles.signupStepCard} ${styles.signupWizardPanel}`}
                        aria-labelledby="signup-step-details"
                      >
                        <div className={styles.signupStepHeader}>
                          <span className={styles.signupStepNumber}>2</span>
                          <div className={styles.signupStepCopy}>
                            <strong id="signup-step-details">Add your details</strong>
                            <small>Share the essentials Aim4price needs to identify and support you.</small>
                          </div>
                        </div>

                        <div className={styles.signupFieldGrid}>
                          {signupForm.accountType==='business'&&<label className={`${styles.field} ${styles.signupFieldWide}`}><span className={styles.label}>Business name</span><input name="businessName" autoComplete="organization" maxLength={200} className={styles.input} value={signupForm.businessName} onChange={e=>setSignupForm(current=>({...current,businessName:e.target.value}))}/></label>}
                          <label className={styles.field}>
                            <span className={styles.label}>Full name</span>
                            <input
                              type="text"
                              name="name"
                              autoComplete="name"
                              placeholder="Kuyler Geldenhuys"
                              className={styles.input}
                              value={signupForm.name}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  name: event.target.value,
                                }))
                              }
                            />
                          </label>

                          <label className={styles.field}>
                            <span className={styles.label}>Contact number</span>
                            <input
                              type="tel"
                              name="phone"
                              autoComplete="tel"
                              inputMode="tel"
                              placeholder="Phone or WhatsApp number"
                              className={styles.input}
                              value={signupForm.phone}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  phone: event.target.value,
                                }))
                              }
                            />
                          </label>

                          <div className={styles.field}>
                            <span className={styles.label}>
                              Who introduced you to Aim4price?
                            </span>
                            <CustomSelect
                              name="introducedByOption"
                              ariaLabel="Who introduced you to Aim4price?"
                              value={signupForm.introducedByOption}
                              options={introducedByOptions(sender)}
                              placeholder="Choose one"
                              onChange={(value) => {
                                setSignupForm((current) => ({
                                  ...current,
                                  introducedByOption: value,
                                  introducedByName:
                                    value === "other" ? current.introducedByName : "",
                                }));
                              }}
                            />
                          </div>

                          <div className={styles.field}>
                            <span className={styles.label}>Province</span>
                            <CustomSelect
                              name="province"
                              ariaLabel="Province"
                              value={signupForm.province}
                              options={PROVINCE_OPTIONS}
                              placeholder="Choose province"
                              onChange={(province) => {
                                setSignupForm((current) => ({
                                  ...current,
                                  province,
                                }));
                              }}
                            />
                          </div>

                          {signupForm.introducedByOption === "other" ? (
                            <label className={`${styles.field} ${styles.signupFieldWide}`}>
                              <span className={styles.label}>
                                Introduced by name/source
                              </span>
                              <input
                                type="text"
                                name="introducedByName"
                                autoComplete="off"
                                placeholder="Name, business, event, advert, or source"
                                className={styles.input}
                                value={signupForm.introducedByName}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    introducedByName: event.target.value,
                                  }))
                                }
                                required
                              />
                            </label>
                          ) : null}

                          <label className={`${styles.field} ${styles.signupFieldWide}`}>
                            <span className={styles.label}>Town / city</span>
                            <input
                              type="text"
                              name="townCity"
                              autoComplete="address-level2"
                              placeholder="Example: Oudtshoorn"
                              className={styles.input}
                              value={signupForm.townCity}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  townCity: event.target.value,
                                }))
                              }
                            />
                          </label>
                        </div>
                      </section>
                    ) : null}

                    {signupStep === 3 ? (
                      <section
                        ref={signupPanelRef}
                        tabIndex={-1}
                        className={`${styles.signupStepCard} ${styles.signupWizardPanel}`}
                        aria-labelledby="signup-step-account"
                      >
                        <div className={styles.signupStepHeader}>
                          <span className={styles.signupStepNumber}>3</span>
                          <div className={styles.signupStepCopy}>
                            <strong id="signup-step-account">Secure your account</strong>
                            <small>Add your login details, then create your Aim4price account.</small>
                          </div>
                        </div>

                        {billingPricingError && accountAccess==='desktop' ? <p role="alert">{billingPricingError}</p> : null}
                        {selectedBillingPlan ? <div className={styles.billingSignup}>
                          <strong>{billingHeld ? 'Selected plan' : 'Your signup invoice'} · {money(selectedBillingPlan.amountCents)}</strong>
                          <p>{selectedBillingPlan.description} · {selectedBillingPlan.interval === 'once' ? 'One-time charge' : selectedBillingPlan.interval === 'monthly' ? 'Monthly' : 'Annual'} · No VAT applicable.</p>
                          {billingHeld ? <p>Billing is on hold. You won’t receive a signup invoice.</p> : <p>Payment due {selectedBillingPlan.dueDays === 0 ? 'on issue' : `within ${selectedBillingPlan.dueDays} days`}. Your invoice will be available in your account and emailed after signup.</p>}
                          <label>Billing name<input value={billing.name} placeholder={signupForm.name || 'Name or business name'} onChange={e=>setBilling({...billing,name:e.target.value})}/></label>
                          <label>Billing email<input type="email" value={billing.email} placeholder={signupForm.email || 'Uses your account email if left blank'} onChange={e=>setBilling({...billing,email:e.target.value})}/></label>
                          <label>Billing address<textarea required value={billing.address} maxLength={600} onChange={e=>setBilling({...billing,address:e.target.value})}/></label>
                          <label><input type="checkbox" checked={billing.accepted} onChange={e=>setBilling({...billing,accepted:e.target.checked})}/> I agree to this price and billing interval. Recurring invoices start after my first payment.</label>
                        </div> : null}
                        <div className={styles.signupFieldGrid}>
                          <label className={`${styles.field} ${styles.signupFieldWide}`}>
                            <span className={styles.label}>Email address</span>
                            <input
                              type="email"
                              name="email"
                              autoComplete="email"
                              inputMode="email"
                              placeholder="name@example.com"
                              className={styles.input}
                              value={signupForm.email}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  email: event.target.value,
                                }))
                              }
                            />
                          </label>

                          <label className={styles.field}>
                            <div className={styles.labelRow}>
                              <span className={styles.label}>Password</span>
                              <span className={styles.helperText}>
                                Minimum 8 characters
                              </span>
                            </div>

                            <div className={styles.passwordWrap}>
                              <input
                                type={showSignupPassword ? "text" : "password"}
                                name="password"
                                autoComplete="new-password"
                                minLength={8}
                                placeholder="Create a secure password"
                                className={`${styles.input} ${styles.passwordInput}`}
                                value={signupForm.password}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    password: event.target.value,
                                  }))
                                }
                              />

                              <button
                                type="button"
                                onClick={() =>
                                  setShowSignupPassword((current) => !current)
                                }
                                className={styles.passwordToggle}
                                aria-label={
                                  showSignupPassword ? "Hide password" : "Show password"
                                }
                              >
                                {showSignupPassword ? "Hide" : "Show"}
                              </button>
                            </div>
                          </label>

                          <label className={styles.field}>
                            <span className={styles.label}>Confirm password</span>
                            <input
                              type={showSignupPassword ? "text" : "password"}
                              name="confirmPassword"
                              autoComplete="new-password"
                              minLength={8}
                              placeholder="Repeat your password"
                              className={styles.input}
                              value={signupForm.confirmPassword}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  confirmPassword: event.target.value,
                                }))
                              }
                            />
                          </label>

                          <label className={`${styles.checkboxRow} ${styles.signupFieldWide} ${styles.termsChoice}`}>
                            <input
                              type="checkbox"
                              className={styles.checkbox}
                              checked={signupForm.acceptTerms}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  acceptTerms: event.target.checked,
                                }))
                              }
                            />
                            <span>
                              I agree to the <a href="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Service</a> and acknowledge the <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
                            </span>
                          </label>
                        </div>
                      </section>
                    ) : null}
                  </div>
                </div>

                <div className={styles.signupFooter}>
                  {signupStep === 1 ? (
                    <Link href="/" className={styles.secondaryButton}>
                      Cancel
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => moveToSignupStep((signupStep - 1) as SignupStep)}
                      disabled={isSubmitting}
                    >
                      Back
                    </button>
                  )}

                  <button
                    type="submit"
                    className={`${styles.primaryButton} ${styles.signupPrimaryButton}`}
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? "Creating account..."
                      : signupStep < 3
                        ? "Next"
                        : "Create account"}
                  </button>
                </div>
              </form>
            ) : null}

            {mode === "login" ? (
              <form
                className={styles.form}
                onSubmit={handleLoginSubmit}
                noValidate
              >
                <label className={styles.field}>
                  <span className={styles.label}>Email address or username</span>
                  <input
                    type="text"
                    name="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Email address or desktop username"
                    className={styles.input}
                    value={loginForm.email}
                    onChange={(event) =>
                      setLoginForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>

                <label className={styles.field}>
                  <div className={styles.labelRow}>
                    <span className={styles.label}>Password</span>
                    <button
                      type="button"
                      className={styles.inlineTextButton}
                      onClick={() => {
                        if (loginForm.email.trim() && !isEmailLogin(loginForm.email)) {
                          setNotice({ tone: "info", title: "Desktop password", text: "Ask your business owner to reset your desktop password." });
                        } else updateHashAndMode("forgot");
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>

                  <div className={styles.passwordWrap}>
                    <input
                      type={showLoginPassword ? "text" : "password"}
                      name="password"
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className={`${styles.input} ${styles.passwordInput}`}
                      value={loginForm.password}
                      onChange={(event) =>
                        setLoginForm((current) => ({
                          ...current,
                          password: event.target.value,
                        }))
                      }
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowLoginPassword((current) => !current)
                      }
                      className={styles.passwordToggle}
                      aria-label={
                        showLoginPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showLoginPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </label>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={loginForm.rememberMe}
                    onChange={(event) =>
                      setLoginForm((current) => ({
                        ...current,
                        rememberMe: event.target.checked,
                      }))
                    }
                  />
                  <span>Keep me signed in on this device.</span>
                </label>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Logging in..." : copy.action}
                </button>
              </form>
            ) : null}

            {mode === "forgot" ? (
              <form
                className={styles.form}
                onSubmit={handleForgotSubmit}
                noValidate
              >
                <label className={styles.field}>
                  <span className={styles.label}>Email address</span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    placeholder="name@example.com"
                    className={styles.input}
                    value={forgotForm.email}
                    onChange={(event) =>
                      setForgotForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Sending reset email..." : copy.action}
                </button>
              </form>
            ) : null}

            <p className={styles.footerText}>
              {copy.footer}{" "}
              <button
                type="button"
                className={styles.footerButton}
                onClick={() =>
                  updateHashAndMode(
                    mode === "signup"
                      ? "login"
                      : mode === "forgot"
                        ? "login"
                        : "signup",
                  )
                }
              >
                {copy.footerAction}
              </button>
            </p>
          </section>
        </section>
      </div>
    </main>
  );
}
