import { maskTransactionRef } from "./lifecycle.js";
import { maskSensitiveText } from "../notifications.js";

export const QUEUE_DISPLAY_NAMES = {
  billing_review: "Billing team",
  it_support: "IT Support",
  examination_support: "Examination Support",
  registration_support: "Registration Support",
  scholarship_support: "Scholarship Support",
  academic_support: "Academic Support",
  general_review: "Support team",
};

const SECONDARY_LABELS = {
  billing: "billing issue",
  account_access: "account access issue",
  examination: "admit card issue",
  registration: "registration issue",
  scholarship: "scholarship issue",
  technical: "technical issue",
  academic: "academic inquiry",
};

function stableHash(str) {
  let h = 2166136261;
  const s = String(str || "TKT");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pickVariant(ticketId, variants) {
  if (!variants.length) return "";
  return variants[stableHash(ticketId) % variants.length];
}

function firstNameFromOwner(ownerName) {
  const clean = String(ownerName || "").trim();
  if (!clean) return null;
  const part = clean.split(/\s+/)[0];
  return part && part.length >= 2 ? part : null;
}

/**
 * Single replyBrief object passed to BOTH deterministic composeReply() and LLM reply mode.
 */
export function buildReplyBrief(
  decision,
  config,
  { studentOwnerName = null, slaTargetMinutes = null, incidentOpen = false } = {}
) {
  const rf = config?.requiredFields?.fields || {};
  const article = decision.primaryArticle || null;
  const queueDisplayName =
    QUEUE_DISPLAY_NAMES[decision.destinationQueue] || "Support team";

  const missingFields = (decision.missingFieldIds || []).map((id) => ({
    id,
    label: rf[id]?.label || id.replaceAll("_", " "),
    example: rf[id]?.example || null,
    question: rf[id]?.question || `Please share ${id.replaceAll("_", " ")}.`,
    questionHinglish: rf[id]?.questionHinglish || rf[id]?.question || null,
    questionHi: rf[id]?.questionHi || rf[id]?.question || null,
    formatHint: rf[id]?.pattern ? `format example: ${rf[id].example || id}` : null,
  }));

  const extracted = decision.extractedFields || {};
  const maskedReferences = [];
  if (extracted.transaction_reference) {
    maskedReferences.push({
      id: "transaction_reference",
      value: maskTransactionRef(extracted.transaction_reference),
    });
  }
  if (extracted.student_id) {
    maskedReferences.push({ id: "student_id", value: extracted.student_id });
  }
  if (extracted.error_message) {
    maskedReferences.push({ id: "error_message", value: extracted.error_message });
  }

  return {
    ticketId: decision.ticketId,
    studentFirstName: firstNameFromOwner(studentOwnerName),
    language: decision.language || "en",
    category: decision.category,
    intent: decision.intent || "general",
    urgency: decision.urgency || "medium",
    sentiment: decision.sentiment || "neutral",
    queueDisplayName,
    needsHuman: Boolean(decision.needsHuman),
    actionStatus: decision.actionStatus || "none",
    proposedAction: decision.proposedAction || null,
    missingFields,
    missingFieldIds: decision.missingFieldIds || [],
    optionalFields: (decision.optionalQuestions || []).length > 0
      ? ["registration_semester"]
      : [],
    sources: decision.sources || [],
    articleId: article?.id || null,
    articleTitle: article?.title || null,
    kbGuidance: article?.studentGuidance || null,
    slaTargetMinutes: typeof slaTargetMinutes === "number" ? slaTargetMinutes : null,
    deadlineEvidence: decision.deadlineEvidence || null,
    incidentOpen: Boolean(incidentOpen || decision.flags?.technicalIncident),
    incidentId: decision.flags?.incidentId || null,
    sensitiveDataDetected: Boolean(decision.flags?.sensitiveDataDetected),
    isAccountTopic:
      decision.category === "account_access" ||
      article?.id === "ACC-01" ||
      Boolean(decision.flags?.sensitiveDataDetected),
    secondaryIntents: decision.secondaryIntents || [],
    maskedReferences,
    isFollowUp: Boolean(decision.isFollowUp),
    latestStudentMessage: decision.latestStudentMessage || null,
  };
}

function isRealProblem(brief) {
  return (
    brief.incidentOpen ||
    brief.needsHuman ||
    ["BILL-02", "BILL-03", "BILL-04"].includes(brief.articleId) ||
    brief.urgency === "critical" ||
    brief.urgency === "high"
  );
}

/**
 * Deterministic human-sounding reply composer (~60-110 words max, short paragraphs,
 * 2-3 stable variants chosen by hash of ticketId — never random).
 * Supports English, Hinglish (Roman Hindi), and Devanagari Hindi.
 */
export function composeReply(brief) {
  const id = brief.ticketId || "TKT";
  const hi = brief.studentFirstName ? `Hi ${brief.studentFirstName}, ` : "";
  const isUrgent = brief.urgency === "critical" || brief.urgency === "high";
  const queue = brief.queueDisplayName;
  const sourceTag = brief.sources.length > 0 ? ` · Guide ${brief.sources.join(", ")}` : "";
  const footer = `Ticket ${id}${sourceTag}`;
  const blocks = [];

  // ---------- HINGLISH ----------
  if (brief.language === "hinglish" && !brief.isFollowUp) {
    const greet = brief.studentFirstName ? `Hi ${brief.studentFirstName}, ` : "";
    if (brief.incidentOpen) {
      blocks.push(
        `${greet}Portal outage ke liye sorry — ye hamari taraf se ek jaani-pehchani samasya hai aur ${queue} is par kaam kar rahi hai. Abhi aur details bhejne ki zaroorat nahi hai.`
      );
    } else if (brief.articleId === "BILL-02" && brief.intent === "policy_question") {
      blocks.push(
        `${greet}Duplicate payment policy ke mutabik, har refund request pehle ${queue} dwara verify hoti hai. Is sawal se koi refund request open nahi ki gayi hai.`
      );
    } else if (brief.articleId === "BILL-02") {
      const deadline = brief.deadlineEvidence ? ` (${brief.deadlineEvidence})` : "";
      blocks.push(
        `${greet}Do baar payment hone ki pareshani ke liye sorry${deadline}. Maine ise ${queue} ko bhej diya hai${isUrgent ? " aur urgent mark kiya hai" : ""}. Abhi koi refund issue nahi hua hai — pehle ek reviewer dono payments check karega.`
      );
    } else if (brief.articleId === "BILL-03") {
      blocks.push(
        `${greet}Payment record correction ek sensitive request hai. Maine ise ${queue} ko bhej diya hai. Abhi koi badlav nahi kiya gaya hai — pehle identity aur document verification hoga.`
      );
    } else if (brief.articleId === "BILL-04") {
      blocks.push(
        `${greet}Payment amount mismatch ke liye sorry. Maine ise ${queue} ko bhej diya hai. Verification se pehle koi adjustment nahi hota.`
      );
    } else if (brief.articleId === "EXAM-01" && !brief.needsHuman) {
      blocks.push(`${greet}Aap apna admit card seedhe portal se download kar sakte hain:`);
      blocks.push("1. Student portal ke Exam section mein jayein.\n2. Apna admit card download karein.");
      blocks.push(`Agar wahan nahi mil raha, to yahan reply karein aur main ise ${queue} ko bhej dunga.`);
    } else if (brief.articleId === "ACC-01") {
      blocks.push(`${greet}Access wapas paane ke liye official reset process use karein:`);
      blocks.push("1. Login page kholein.\n2. Official self-service password reset process follow karein.");
      blocks.push("Suraksha ke liye apna password ya OTP kabhi share na karein.");
    } else {
      blocks.push(
        `${greet}${
          brief.needsHuman
            ? `Maine aapki request ${queue} ko review ke liye bhej di hai.`
            : `Main aapki ${queue} ke saath madad karne ke liye taiyaar hoon.`
        }`
      );
    }

    if (brief.sentiment !== "neutral" && isRealProblem(brief)) {
      blocks.push("Aapki frustration samajh aati hai — hum iska poora dhyan rakh rahe hain.");
    }

    if (brief.maskedReferences.length > 0) {
      blocks.push(
        `Noted details: ${brief.maskedReferences.map((r) => `${r.id.replaceAll("_", " ")} ${r.value}`).join(", ")}.`
      );
    }

    if (brief.missingFields.length > 0) {
      const bullets = brief.missingFields.map(
        (f) => `• ${f.label}${f.example ? ` (jaise ${f.example})` : ""}`
      );
      blocks.push(`Aage badhne ke liye kripya ye batayein:\n${bullets.join("\n")}`);
    }

    if (brief.isAccountTopic && brief.articleId !== "ACC-01") {
      blocks.push("Yaad rakhein: kabhi bhi apna password ya OTP share na karein.");
    }

    if (brief.needsHuman && brief.slaTargetMinutes) {
      blocks.push(`Hum lagbhag ${Math.round(brief.slaTargetMinutes)} minute ke andar jawab dene ki koshish karenge.`);
    }

    blocks.push(footer);
    return blocks.join("\n\n");
  }

  // ---------- DEVANAGARI HINDI ----------
  if (brief.language === "hi" && !brief.isFollowUp) {
    const greet = brief.studentFirstName ? `नमस्ते ${brief.studentFirstName}, ` : "";
    if (brief.incidentOpen) {
      blocks.push(
        `${greet}पोर्टल आउटेज की असुविधा के लिए खेद है — यह एक ज्ञात समस्या है और ${queue} इसे देख रही है। अभी अतिरिक्त जानकारी भेजने की आवश्यकता नहीं है।`
      );
    } else if (brief.articleId === "BILL-02") {
      blocks.push(
        `${greet}दो बार भुगतान होने की परेशानी के लिए खेद है। मैंने इसे ${queue} को भेज दिया है${isUrgent ? " और अर्जेंट मार्क किया है" : ""}। अभी कोई रिफंड जारी नहीं हुआ है — पहले समीक्षक दोनों लेनदेन की जांच करेगा।`
      );
    } else if (brief.articleId === "BILL-03") {
      blocks.push(
        `${greet}भुगतान रिकॉर्ड सुधार एक संवेदनशील अनुरोध है। मैंने इसे ${queue} को भेजा है। अभी कोई बदलाव नहीं किया गया है — पहले पहचान सत्यापन होगा।`
      );
    } else if (brief.articleId === "EXAM-01" && !brief.needsHuman) {
      blocks.push(`${greet}आप अपना एडमिट कार्ड पोर्टल से डाउनलोड कर सकते हैं:`);
      blocks.push("1. स्टूडेंट पोर्टल के Exam सेक्शन में जाएं।\n2. वहां से अपना एडमिट कार्ड डाउनलोड करें।");
      blocks.push(`यदि यह उपलब्ध न हो, तो यहां उत्तर दें और मैं इसे ${queue} को भेज दूंगा।`);
    } else if (brief.articleId === "ACC-01") {
      blocks.push(`${greet}कृपया पोर्टल लॉगिन पेज की आधिकारिक पासवर्ड रीसेट प्रक्रिया का उपयोग करें।`);
      blocks.push("सुरक्षा के लिए अपना पासवर्ड या OTP कभी साझा न करें।");
    } else {
      blocks.push(`${greet}आपका अनुरोध ${queue} को समीक्षा के लिए भेज दिया गया है।`);
    }

    if (brief.maskedReferences.length > 0) {
      blocks.push(
        `दर्ज विवरण: ${brief.maskedReferences.map((r) => `${r.value}`).join(", ")}।`
      );
    }

    if (brief.missingFields.length > 0) {
      const bullets = brief.missingFields.map(
        (f) => `• ${f.questionHi || f.label}${f.example && !f.questionHi ? ` (जैसे ${f.example})` : ""}`
      );
      blocks.push(`आगे बढ़ने के लिए कृपया साझा करें:\n${bullets.join("\n")}`);
    }

    if (brief.needsHuman && brief.slaTargetMinutes) {
      blocks.push(`हम लगभग ${Math.round(brief.slaTargetMinutes)} मिनट में उत्तर देने का लक्ष्य रखते हैं।`);
    }

    blocks.push(footer);
    return blocks.join("\n\n");
  }

  // ---------- FOLLOW-UP REPLIES (context-aware, always masked!) ----------
  if (brief.isFollowUp && brief.latestStudentMessage) {
    const safeLatest = maskSensitiveText(brief.latestStudentMessage);
    const snippet =
      safeLatest.length > 80
        ? `${safeLatest.slice(0, 77)}...`
        : safeLatest;
    blocks.push(`${hi}Thanks for sharing that update ("${snippet}"). I've added it to your request for our ${queue}.`);
    if (brief.maskedReferences.length > 0) {
      blocks.push(
        `We now have: ${brief.maskedReferences.map((r) => `${r.id.replaceAll("_", " ")} (${r.value})`).join(", ")}.`
      );
    }
    if (brief.missingFields.length > 0) {
      const bullets = brief.missingFields.map(
        (f) => `• ${f.label}${f.example ? ` (for example, ${f.example})` : ""}`
      );
      blocks.push(`To keep things moving, could you also share:\n${bullets.join("\n")}`);
    } else {
      blocks.push(`We have everything we need for our ${queue} to take a look. No action has been completed yet.`);
    }
    blocks.push(footer);
    return blocks.join("\n\n");
  }

  // ---------- ENGLISH (main structured human-agent anatomy) ----------
  // 1. Opening + 2. What happens now
  const deadlineNote = brief.deadlineEvidence
    ? ` I see this is time-sensitive (${brief.deadlineEvidence}).`
    : "";

  if (brief.incidentOpen) {
    const opening = pickVariant(id, [
      `${hi}Sorry you're running into this — this is a known issue caused by an active portal outage right now.`,
      `${hi}I'm sorry for the trouble logging in — this is a known issue confirmed by our system status.`,
    ]);
    blocks.push(opening);
    blocks.push(
      `I've linked your ticket to our active incident with ${queue}, so you don't need to send any extra details right now.`
    );
  } else if (brief.articleId === "BILL-02" && brief.intent === "policy_question") {
    blocks.push(
      `${hi}Happy to explain how duplicate payments are handled. Refunds are never issued automatically — our ${queue} verifies the transaction reference first before anything is approved.`
    );
    blocks.push(`No refund request has been opened from this question.`);
  } else if (brief.articleId === "BILL-02") {
    const opening = isUrgent
      ? `${hi}Sorry you were charged twice.${deadlineNote}`
      : pickVariant(id, [
          `${hi}Sorry you were charged twice — I know that's stressful.${deadlineNote}`,
          `${hi}I'm sorry to hear about the duplicate charge.${deadlineNote}`,
        ]);
    blocks.push(opening);
    if (brief.sentiment !== "neutral") {
      blocks.push(`I understand how frustrating payment issues are, and I'm making sure this is clearly flagged.`);
    }
    blocks.push(
      `I've sent this to our ${queue}${isUrgent ? " and marked it urgent" : ""}. We haven't issued a refund yet; a reviewer will check the payments first.`
    );
  } else if (brief.articleId === "BILL-03") {
    blocks.push(`${hi}I can help get this payment record correction looked at.${deadlineNote}`);
    if (brief.sentiment !== "neutral") {
      blocks.push(`I understand how frustrating this is, and we'll handle it carefully.`);
    }
    blocks.push(
      `I've sent your request to our ${queue}. Because record corrections are sensitive, nothing has been changed yet — a reviewer will complete identity and document verification first.`
    );
  } else if (brief.articleId === "BILL-04") {
    blocks.push(`${hi}Sorry the amount on your portal doesn't match what you paid.${deadlineNote}`);
    if (brief.sentiment !== "neutral") {
      blocks.push(`I completely understand your frustration, and we're taking this seriously.`);
    }
    blocks.push(
      `I've sent this to our ${queue}. No balance or ledger entry has been adjusted yet; a reviewer will verify the payment first.`
    );
  } else if (brief.articleId === "EXAM-01" && !brief.needsHuman) {
    // Routine how-to — NO apology!
    blocks.push(`${hi}You can download your admit card straight from the student portal:`);
    blocks.push(`1. Open the student portal and go to the Exam section.\n2. Download your admit card there.`);
    blocks.push(`If that doesn't work, reply here and I'll pass it to ${queue}.`);
  } else if (brief.articleId === "EXAM-01") {
    blocks.push(`${hi}Sorry your admit card isn't available right now.${deadlineNote}`);
    blocks.push(`I've sent this to ${queue} to check availability for you.`);
  } else if (brief.articleId === "ACC-01") {
    blocks.push(`${hi}You can reset your access using the official self-service process:`);
    blocks.push(`1. Go to the student portal login page.\n2. Follow the official password reset steps.`);
    blocks.push(`For your security, never share passwords, OTPs, or verification codes. If you're still locked out, reply here and I'll pass it to ${queue}.`);
  } else if (brief.articleId === "TECH-01") {
    blocks.push(`${hi}Sorry you're having trouble with the portal. Our system status shows normal portal operation right now.`);
    blocks.push(`I'll gladly get this over to ${queue} once we have a couple of quick details.`);
  } else if (brief.articleId === "REG-01") {
    blocks.push(
      brief.missingFields.length > 0
        ? `${hi}Sorry your registration isn't going through. Let's get this to ${queue} quickly.`
        : `${hi}Thanks — I've noted your registration issue and sent it to ${queue} to review.`
    );
  } else if (brief.articleId === "SCH-01") {
    blocks.push(
      brief.missingFields.length > 0
        ? `${hi}I can help get your scholarship inquiry to ${queue}.${deadlineNote}`
        : `${hi}I've routed your scholarship inquiry to ${queue} for review.${deadlineNote}`
    );
  } else {
    blocks.push(
      pickVariant(id, [
        `${hi}Thanks for reaching out. I've sent your request to our ${queue} so a team member can take a closer look.`,
        `${hi}I've passed your request along to our ${queue} for review. Nothing has been changed yet.`,
      ])
    );
  }

  // Acknowledge masked references already provided
  if (brief.maskedReferences.length > 0) {
    blocks.push(
      `Noted on your ticket: ${brief.maskedReferences.map((r) => `${r.id.replaceAll("_", " ")} (${r.value})`).join(", ")}.`
    );
  }

  // 3. What we need — ONLY when missingFields is non-empty
  if (brief.missingFields.length > 0) {
    const bullets = brief.missingFields.map(
      (f) => `• ${f.label}${f.example ? ` (for example, ${f.example})` : ""}`
    );
    blocks.push(`To help us check this faster, please reply with:\n${bullets.join("\n")}`);
  }
  if (brief.optionalFields?.includes("registration_semester") && brief.articleId === "REG-01") {
    blocks.push(`Optional: let us know which semester you're registering for.`);
  }

  // Account safety reminder when sensitive data was pasted or account topic
  if (brief.isAccountTopic && brief.articleId !== "ACC-01") {
    blocks.push(`Please remember: never share passwords, OTPs, or verification codes.`);
  }

  // Secondary intents acknowledgement
  for (const sec of brief.secondaryIntents || []) {
    const label = SECONDARY_LABELS[sec.category] || `${sec.category} issue`;
    blocks.push(`I've also noted your ${label} and will make sure it gets followed up.`);
  }

  // 4. Timing target (never a promise!) + ticket/guide footer
  if (brief.needsHuman && brief.slaTargetMinutes) {
    const mins = Math.max(1, Math.round(brief.slaTargetMinutes));
    blocks.push(`We aim to respond within about ${mins} minutes.`);
  }

  blocks.push(footer);
  return blocks.join("\n\n");
}
