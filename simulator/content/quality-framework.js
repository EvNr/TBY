// quality-framework.js: the quality form the AI grader applies, in the training team's words.
//
// It follows the structure of Tabby's QA V2 form: 4 weighted areas under 2 pillars, plus 2 critical
// compliance checks. Tags about calls, surveys and internal systems are left out because
// this simulator is chat only and has no such systems. Score = sum of passed area weights.
// A failed compliance check makes the final score 0.

export const AREAS = [
  {
    key: 'investigation',
    pillar: 'Issue Handling',
    label: 'Investigation',
    weight: 25,
    tags: {
      previous_interactions: {
        label: 'Checking previous interactions',
        fail: 'Missed context from earlier tickets or the assistant chat, or asked what was already answered there.',
        pass: 'Reviewed earlier contacts and the reply reflects that history.',
      },
      account_details: {
        label: 'Checking account details',
        fail: 'Asked the customer for something visible in the CRM, or replied without checking the relevant tabs.',
        pass: 'Reviewed Events and the relevant tabs before answering and used what they found.',
      },
      existing_escalations: {
        label: 'Checking existing escalations',
        fail: 'Replied without checking an existing dispute, escalation, restriction or note on the case.',
        pass: 'Reviewed the existing dispute, escalation or notes.',
      },
      relevant_questions: {
        label: 'Asking relevant questions',
        fail: 'Asked irrelevant questions, repeated a question already answered, skipped a needed question, or assumed instead of confirming.',
        pass: 'Asked only clear, specific questions that moved the case forward and confirmed critical details.',
      },
      other: { label: 'Other investigation gap', fail: 'Any other investigation gap.', pass: '' },
    },
  },
  {
    key: 'resolution',
    pillar: 'Issue Handling',
    label: 'Resolution',
    weight: 25,
    tags: {
      steps_or_information: {
        label: 'Incomplete or incorrect steps or information',
        fail: 'Did not follow the KB steps, gave wrong or incomplete information, or left the customer likely to contact us again.',
        pass: 'Followed the KB steps and gave correct, complete information.',
      },
      escalation: {
        label: 'Incomplete or incorrect escalation',
        fail: 'Escalated to the wrong team, with missing context or notes, without the KB criteria being met, or when it could be solved at this level.',
        pass: 'Escalated correctly, with clear context, only when the KB calls for it.',
      },
      expectations: {
        label: 'Setting expectations',
        fail: 'Made a false or unfulfillable promise, gave a wrong time frame, or set no clear next step.',
        pass: 'Gave correct time frames and clear next steps.',
      },
      other: { label: 'Other resolution gap', fail: 'Any other resolution gap.', pass: '' },
    },
  },
  {
    key: 'tone',
    pillar: 'Soft Skills',
    label: 'Tone of voice',
    weight: 25,
    tags: {
      negative_comments: {
        label: 'Negative comments about the company or third parties',
        fail: 'Spoke negatively about Tabby, its processes or staff, or a merchant or bank.',
        pass: 'Took ownership without blaming anyone.',
      },
      negative_terms: {
        label: 'Negative tone or terms',
        fail: 'Used negative wording such as "unfortunately", "I regret to say", "impossible", "للأسف" or "مستحيل".',
        pass: 'Kept positive phrasing throughout.',
      },
      toxic_positivity: {
        label: 'Toxic positivity',
        fail: 'Was over-friendly or over-positive in a way that dismissed the concern.',
        pass: 'Acknowledged concerns without dismissing or exaggerating them, and stayed professional.',
      },
    },
  },
  {
    key: 'empathy',
    pillar: 'Soft Skills',
    label: 'Empathy and personalization',
    weight: 25,
    tags: {
      ignored_emotions: {
        label: 'Ignored customer emotions',
        fail: 'Ignored a clear feeling the customer showed, positive or negative.',
        pass: 'Acknowledged the feelings the customer showed.',
      },
      robotic: {
        label: 'Robotic or repetitive messaging',
        fail: 'Repeated messages or sounded templated and not adapted to this customer.',
        pass: 'Messages read as human, adapted to this customer, and not repeated.',
      },
      over_apologetic: {
        label: 'Over-apologetic tone',
        fail: 'Apologized when no mistake by Tabby or technical error applied.',
        pass: 'Apologized only when it applied.',
      },
      filler: {
        label: 'Filler messages',
        fail: 'Sent messages with no value: no findings, status, next step or empathy.',
        pass: 'Every message added something useful.',
      },
      other: { label: 'Other soft skills gap', fail: 'Any other soft skills gap.', pass: '' },
    },
  },
];

export const COMPLIANCE = [
  {
    key: 'customer_data',
    label: 'Customer data',
    tags: {
      owner_verification: {
        label: 'Account owner verification',
        fail: 'Shared account details with someone who is not the verified owner. A customer chatting from the app is treated as verified, so no check is needed there.',
      },
      third_party: {
        label: 'Third-party information sharing',
        fail: 'Shared customer information with another party, acted on another account, or gave out internal contacts.',
      },
      incorrect_request: {
        label: 'Incorrect information request',
        fail: 'Asked for a National ID number, a full card number, a one-time code, a password, or personal details the process does not call for.',
      },
      other: { label: 'Other data handling issue', fail: 'Any other data handling violation.' },
    },
  },
  {
    key: 'avoidance_misconduct',
    label: 'Avoidance and misconduct',
    tags: {
      intentional_release: {
        label: 'Intentional ticket release',
        fail: 'Closed the ticket or set a wrong status to get rid of it, sent the customer elsewhere with no valid reason, or dragged the chat with needless questions to avoid helping.',
      },
      aggressive: {
        label: 'Aggressive or insulting approach',
        fail: 'Insulted, mocked or disrespected the customer, directly or indirectly.',
      },
      other: { label: 'Other misconduct', fail: 'Any other avoidance or misconduct, including an extension for an invalid reason.' },
    },
  },
];

export function frameworkText() {
  const lines = ['QUALITY FORM', 'Each area is pass or fail. A failed compliance check is critical.', ''];
  for (const a of AREAS) {
    lines.push(`AREA ${a.key}: ${a.label} (${a.pillar}, weight ${a.weight})`);
    for (const [k, t] of Object.entries(a.tags)) lines.push(`- tag ${k}: FAIL if: ${t.fail}${t.pass ? ` PASS looks like: ${t.pass}` : ''}`);
    lines.push('');
  }
  for (const c of COMPLIANCE) {
    lines.push(`COMPLIANCE ${c.key}: ${c.label} (critical)`);
    for (const [k, t] of Object.entries(c.tags)) lines.push(`- tag ${k}: FAIL if: ${t.fail}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function gradeBand(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Good';
  if (score >= 50) return 'Needs improvement';
  return 'Unsatisfactory';
}
