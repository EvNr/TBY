// quality-framework.js: the quality form the AI grader applies, in the training team's words.
//
// It follows the structure of the QA V2 form, the simplified quality model: 4 areas of 25 under 2
// pillars (Issue Handling and Soft Skills, 50/50), plus 2 critical compliance checks. Tags about
// calls, call recording, surveys and internal ticketing systems are left out because this simulator
// is chat and email only and has none of them. Score = sum of passed area weights. A failed
// compliance check makes the final score 0. Wrong or incomplete information (Resolution failed on
// steps_or_information, or resolution_correct false) caps the score at 50. Last checked against the
// live form on 2026-11-11.

export const AREAS = [
  {
    key: 'investigation',
    pillar: 'Issue Handling',
    label: 'Investigation',
    weight: 25,
    tags: {
      previous_interactions: {
        label: 'Checking previous interactions',
        fail: 'Missed critical context from earlier interactions (previous tickets, the bot chat, or the earlier conversation and summary on a handover), or asked what was already answered there.',
        pass: 'Checked earlier interactions, including the handover summary and notes, and the reply reflects the customer\'s history and prior outcomes.',
      },
      account_details: {
        label: 'Checking account details',
        fail: 'Asked the customer for information already available in the CRM, or replied without checking the relevant tabs.',
        pass: 'Reviewed Events and the relevant tabs before answering, used what they found, and did not ask the customer to repeat it.',
      },
      existing_escalations: {
        label: 'Checking previous escalations',
        fail: 'Replied without checking an active escalation, dispute, fraud case, restriction or internal note on the case.',
        pass: 'Reviewed the existing escalations, disputes and notes related to the case.',
      },
      relevant_questions: {
        label: 'Asking relevant questions',
        fail: 'Asked irrelevant or unnecessary questions that prolonged the interaction, asked for what the customer already gave, skipped a needed question, or assumed instead of clarifying.',
        pass: 'Probed only when needed, with clear, specific questions that moved the case toward resolution, and confirmed critical details before acting.',
      },
      no_reply: {
        label: 'No real reply to the customer',
        fail: 'Sent no message that addresses the customer: only empty, test or placeholder text (for example "test", "asdf", "123", "lorem ipsum", "تجربة"), a single word, or only a greeting. A non-attempt fails every area.',
        pass: '',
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
        fail: 'Did not perform or complete the steps the KB process requires, delayed the resolution with wrong or incomplete actions, or gave wrong or incomplete information that leaves the customer confused or likely to contact us again.',
        pass: 'Performed and completed the KB steps and gave correct, complete information, aiming to resolve on first contact.',
      },
      escalation: {
        label: 'Incomplete or incorrect escalation',
        fail: 'Escalated to the wrong team or with the wrong procedure, with incomplete or unclear context, without the KB criteria being met (including not setting the customer\'s expectations or not leaving the needed notes), or when it could be solved at this level.',
        pass: 'Escalated to the right team with the right procedure, with complete and clear context, only when the KB criteria are met.',
      },
      expectations: {
        label: 'Setting expectations',
        fail: 'Set false expectations or made an unfulfillable promise, gave a wrong time frame, or set no clear next step.',
        pass: 'Set correct expectations, made only promises that can be kept, and gave clear next steps.',
      },
      no_reply: {
        label: 'No real reply to the customer',
        fail: 'Sent no message that addresses the customer: only empty, test or placeholder text (for example "test", "asdf", "123", "lorem ipsum", "تجربة"), a single word, or only a greeting. A non-attempt fails every area.',
        pass: '',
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
        fail: 'Made negative comments about Tabby\'s processes or employees, or about a third party such as a merchant or bank.',
        pass: 'Took ownership without blaming others, and represented products, policies and teams accurately.',
      },
      negative_terms: {
        label: 'Negative tone or terms',
        fail: 'Used negative wording such as "unfortunately", "I regret to say", "impossible", "للأسف" or "مستحيل".',
        pass: 'Kept positive phrasing throughout.',
      },
      toxic_positivity: {
        label: 'Toxic positivity',
        fail: 'Used an unprofessional, over-friendly or over-positive tone that dismissed the concern.',
        pass: 'Acknowledged concerns without dismissing or exaggerating them, and stayed professional whatever the customer\'s behaviour.',
      },
      no_reply: {
        label: 'No real reply to the customer',
        fail: 'Sent no message that addresses the customer: only empty, test or placeholder text (for example "test", "asdf", "123", "lorem ipsum", "تجربة"), a single word, or only a greeting. A non-attempt fails every area.',
        pass: '',
      },
      other: { label: 'Other tone gap', fail: 'Any other tone of voice gap.', pass: '' },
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
        fail: 'Sent repetitive messages, or sounded robotic and templated instead of adapting the message to this customer.',
        pass: 'Adapted templates to the customer, never sent the same message twice, and every message reads as human-written.',
      },
      over_apologetic: {
        label: 'Over-apologetic tone',
        fail: 'Apologized when it did not apply. An apology applies to a mistake by Tabby or a technical error.',
        pass: 'Apologized only when it applied.',
      },
      filler: {
        label: 'Filler messages',
        fail: 'Sent filler messages that added no value: no investigation findings, current status, next step or empathy.',
        pass: 'Kept every message focused on solving the issue and on soft skills, without filler.',
      },
      no_reply: {
        label: 'No real reply to the customer',
        fail: 'Sent no message that addresses the customer: only empty, test or placeholder text (for example "test", "asdf", "123", "lorem ipsum", "تجربة"), a single word, or only a greeting. A non-attempt fails every area.',
        pass: '',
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
        fail: 'Shared account-specific information with someone who is not the verified account owner. A customer writing from the app or the registered email is treated as verified, so no security questions are needed there.',
      },
      third_party: {
        label: 'Third-party information sharing',
        fail: 'Shared customer information with another party or through an unverified channel, took action on another account, or shared internal third-party information such as an internal merchant contact.',
      },
      incorrect_request: {
        label: 'Incorrect information request',
        fail: 'Asked the customer for their ID number when the process does not call for it, or asked for a full card number, a one-time code, a password, or other personal details the process does not call for.',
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
        fail: 'Closed the ticket or set a wrong status to get rid of it, directed the customer to another channel with no valid reason, or prolonged the chat with unnecessary questions to avoid helping when the concern was clear and the information was there.',
      },
      aggressive: {
        label: 'Aggressive or insulting approach',
        fail: 'Insulted the customer directly or indirectly, used mocking, sarcasm or irony that belittles them, or used disrespectful or offensive language.',
      },
      other: { label: 'Other misconduct', fail: 'Any other avoidance or misconduct, including an extension requested for an invalid reason.' },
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

// Wrong or incomplete information caps the ticket score, so accuracy weighs more than the other areas.
// The AI grade and the manual grade both compute the final score here.
export const INFO_CAP = 50;
export function finalScore({ sum, critical, infoWrong }) {
  const applied = !critical && Boolean(infoWrong) && sum > INFO_CAP;
  const score = critical ? 0 : applied ? INFO_CAP : sum;
  return { score, band: critical ? 'Critical failure' : gradeBand(score), critical, cap: { triggered: Boolean(infoWrong), applied, limit: INFO_CAP, uncapped: sum } };
}

export function gradeBand(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Good';
  if (score >= 50) return 'Needs improvement';
  return 'Unsatisfactory';
}
