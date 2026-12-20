-- Seller text + email templates modeled on the Land Investor Accelerator (LIA) lead process (Dec 19, 2026, Damien:
-- "model it after Leah, the rest throw in the trash"). Two-call close, offer call within 48 hrs, range offers,
-- walk sellers through the contract, follow-up by lead stage (Hot 7 days, Warm 14, Nurture on a set date).
-- Damien's rules: texts open with Mr./Ms. + last name and end "Reply STOP to unsubscribe"; emails show one contact
-- (his seller line), no second email address. Merge fields: {{last_name}} {{first_name}} {{property_address}} {{county}}.
-- Keeps "Testimonial request" (the testimonial button uses it by name). Mail letters (kind 'mail') are untouched.
delete from templates where kind in ('text','email') and name <> 'Testimonial request';

insert into templates (kind, name, subject, body, updated_at) values
-- TEXTS ---------------------------------------------------------------
('text', '1. New lead - missed your call (speed to lead)', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien with Dominion Land Group. You reached out about your property at {{property_address}} and I just tried you. Is now a good time to talk, or what time works today? Reply STOP to unsubscribe.$t$, now()),
('text', '2. After Call 1 - book the offer call (48 hrs)', null,
$t$Hi Mr./Ms. {{last_name}}, thank you for your time today. I'm putting your numbers together for {{property_address}}. Does tomorrow at ____ work for a quick call to go over them? Reply STOP to unsubscribe.$t$, now()),
('text', '3. Offer range - after the offer call', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien. Following up on the range we talked about for {{property_address}} ($____ to $____). Our goal is to get you your number with the best terms. Any questions I can answer? Reply STOP to unsubscribe.$t$, now()),
('text', '4. Agreement sent - check your email', null,
$t$Hi Mr./Ms. {{last_name}}, I just emailed the agreement for {{property_address}}. It takes about 5 minutes and I'm happy to walk through it with you on the phone. What time works? Reply STOP to unsubscribe.$t$, now()),
('text', '5. Agreement not signed yet (follow up)', null,
$t$Hi Mr./Ms. {{last_name}}, just making sure you got the agreement for {{property_address}}. Is there anything you'd like me to explain or change before you sign? Reply STOP to unsubscribe.$t$, now()),
('text', '6. Hot lead check-in (7 days)', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien with Dominion Land Group checking in on {{property_address}}. Are you still looking to sell in the next few weeks? I'm ready when you are. Reply STOP to unsubscribe.$t$, now()),
('text', '7. Warm lead check-in (14 days)', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien with Dominion Land Group. Checking in on {{property_address}}. Has anything changed on your timeline? If you have an offer on the table, give us the chance to counter it. Reply STOP to unsubscribe.$t$, now()),
('text', '8. Nurture - checking back like I promised', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien with Dominion Land Group. You mentioned the timing wasn't right yet for {{property_address}}, so I'm checking back like I said I would. Is now a better time to talk? Reply STOP to unsubscribe.$t$, now()),
('text', '9. Did you get my letter?', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien with Dominion Land Group. I sent you a letter about your property at {{property_address}}. Would you consider selling if the number and terms were right? Reply STOP to unsubscribe.$t$, now()),
('text', '10. Final check-in', null,
$t$Hi Mr./Ms. {{last_name}}, this is Damien with Dominion Land Group. I don't want to bother you, so this is my last check-in about {{property_address}}. If you ever decide to sell, just text or call me at (704) 387-3482. Reply STOP to unsubscribe.$t$, now()),
-- EMAILS --------------------------------------------------------------
('email', '1. Your offer (range) - after Call 1', 'Your numbers for {{property_address}}',
$t$Hi Mr./Ms. {{last_name}},

Thank you for taking the time to talk with me about {{property_address}}. Based on what you shared and the recent sales nearby, here is where we can be:

Offer range: $______ to $______
- The low end is a cash offer with a quick close.
- The high end works if we have more time to close.

With us there are no agent commissions, we pay the closing costs, you sell as-is, and we close on your timeline through a licensed closing attorney.

Our goal is to get you your number with the best terms. If you have another offer on the table, give us the chance to counter it.

What's the best time for a quick call to go over this? If the range works for you, I'll send the agreement and walk you through it on the phone.

Thank you,
Damien Dupee
Dominion Land Group
(704) 387-3482$t$, now()),
('email', '2. Agreement attached - what happens next', 'Agreement for {{property_address}}',
$t$Hi Mr./Ms. {{last_name}},

Attached is the agreement for {{property_address}}, as we discussed. Here is what happens after you sign:

1. We open the file with the closing attorney right away.
2. The attorney checks the title (usually about 2 weeks).
3. You sign the closing papers with a notary, at a time that works for you.
4. You get your money at closing. We pay the closing costs.

The parts to look at are the price, the closing date and the inspection period. I'm happy to walk through it with you on the phone so nothing is confusing. What time works?

Thank you,
Damien Dupee
Dominion Land Group
(704) 387-3482$t$, now()),
('email', '3. Agreement not signed yet', 'Checking in on the agreement for {{property_address}}',
$t$Hi Mr./Ms. {{last_name}},

Just checking that you received the agreement for {{property_address}}. Is there anything you'd like me to explain, or anything you'd like changed before you sign?

If it's easier, we can go over it together on the phone in about 5 minutes.

Thank you,
Damien Dupee
Dominion Land Group
(704) 387-3482$t$, now()),
('email', '4. Prefers email - a few questions before the offer', 'A few quick questions about {{property_address}}',
$t$Hi Mr./Ms. {{last_name}},

Thank you for reaching out about {{property_address}}. Email works great. So I can put together the best offer for you, could you answer a few quick questions?

1. What has you thinking about selling now?
2. Is there a timeline you have in mind?
3. Have you considered listing it with an agent?
4. Has anything been done on the property (survey, perc test, well, septic, clearing)?
5. Is anyone else part of the decision?
6. Do you have a price in mind?

Once I hear back, I'll send you your numbers within 48 hours.

Thank you,
Damien Dupee
Dominion Land Group
(704) 387-3482$t$, now()),
('email', '5. No response - following up', 'Following up on {{property_address}}',
$t$Hi Mr./Ms. {{last_name}},

I wanted to follow up on {{property_address}}. Are you still open to selling? If the timing isn't right, just let me know when would be better and I'll check back then.

Thank you,
Damien Dupee
Dominion Land Group
(704) 387-3482$t$, now()),
('email', '6. Nurture - checking back later', 'Checking back on {{property_address}}',
$t$Hi Mr./Ms. {{last_name}},

When we last spoke, you mentioned the timing wasn't right yet for {{property_address}}. I'm checking back like I promised. Has anything changed?

If you have an offer on the table, give us the opportunity to counter it. Our goal is to get you your number with the best terms.

Thank you,
Damien Dupee
Dominion Land Group
(704) 387-3482$t$, now());

select kind, count(*) from templates group by kind;
