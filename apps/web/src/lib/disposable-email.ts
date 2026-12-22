// Common disposable / throwaway email providers. Bots use these because they can
// still receive the verification email. Extend this list as new abuse domains appear.
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamail.biz",
  "guerrillamailblock.com", "sharklasers.com", "grr.la", "pokemail.net", "spam4.me",
  "10minutemail.com", "10minutemail.net", "10minemail.com", "20minutemail.com", "tempmail.com",
  "temp-mail.org", "temp-mail.io", "tempmailo.com", "tempmail.net", "tempinbox.com",
  "throwawaymail.com", "trashmail.com", "trashmail.net", "trashmail.de", "trash-mail.com",
  "yopmail.com", "yopmail.net", "yopmail.fr", "cool.fr.nf", "jetable.org",
  "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "mailnesia.com",
  "mintemail.com", "mohmal.com", "emailondeck.com", "fakeinbox.com", "fakemail.net",
  "getairmail.com", "harakirimail.com", "incognitomail.com", "instant-mail.de", "mailcatch.com",
  "mailforspam.com", "mailnull.com", "mailsac.com", "mytemp.email", "moakt.com",
  "mt2015.com", "mvrht.net", "owlymail.com", "spambox.us", "spamgourmet.com",
  "spamhereplease.com", "tempr.email", "tmail.ws", "tmpmail.net", "tmpmail.org",
  "burnermail.io", "discard.email", "discardmail.com", "emailfake.com", "emkei.cz",
  "inboxbear.com", "linshiyouxiang.net", "luxusmail.org", "mail-temp.com", "mailtemp.info",
  "mohmal.in", "mytrashmail.com", "one-time.email", "priyo.email", "rmqkr.net",
  "spamex.com", "temporary-mail.net", "tempail.com", "tempmailaddress.com", "throwam.com",
  "vomoto.com", "wegwerfmail.de", "wegwerfmail.net", "zetmail.com", "1secmail.com",
  "1secmail.net", "1secmail.org", "esiix.com", "wwjmp.com", "xojxe.com",
  "yevme.com", "dcctb.com", "icznn.com", "ezztt.com", "vjuum.com",
]);

export function isDisposableEmail(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at === -1) return false;
  const domain = email.slice(at + 1).trim().toLowerCase();
  return DISPOSABLE_DOMAINS.has(domain);
}
