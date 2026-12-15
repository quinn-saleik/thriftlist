// About tab copy. Plain HTML; edit freely.
const TIPS = [
  ["Buy what you'll use, not what you can flip", "Please don't clear charity racks to resell online. Underpriced coats, kids' clothes, work clothes and furniture are often what a family on a tight budget came for."],
  ["Resell fairly", "If you resell, source from estate sales, your own closet or dealer markets, and leave the basics on the shelf."],
  ["Donate before you sell", "Choose local, mission-driven nonprofits over big corporations and for-profit bins, so your donation funds programs here. They're the teal pins in Give."],
  ["Donate clean and working", "Broken or dirty items cost charities money to throw away."],
  ["Don't help price people out", "When thrifting gets trendy, prices climb. Keep shopping the budget spots, skip haggling at charity shops, and pay small vintage dealers fairly."],
  ["Spread the love", "Visit lots of shops, not just the famous ones, and skip hauls that clean a shop out."],
  ["Be kind", "Write fair reviews, and don't post photos of other shoppers or staff."],
];

export const ABOUT_HTML = `
<section class="qnote">
  <div class="qwho"><span class="avatar">Q</span><b>From Quinn</b></div>
  <p>Hi! I'm Quinn, the creator of ThriftList. I've always loved the treasure hunt (and the budget-friendliness) of shopping secondhand. ThriftList aims to connect people with local nonprofits while cutting down on overconsumption and fast fashion. Send me info and feedback anytime, and check out my tips for thrifting ethically below!</p>
  <p class="sig">– Quinn</p>
</section>

<h3 class="abh">My tips for thrifting ethically</h3>
<div class="tips">${TIPS.map(([t, d], i) => `<details class="tipc"><summary><b class="n">${i + 1}</b><span>${t}</span></summary><p>${d}</p></details>`).join("")}</div>

<h3 class="abh">Send feedback</h3>
<form id="fbForm">
  <div class="kchips">
    <label><input type="radio" name="kind" value="idea" checked><span class="kchip">💡 Idea</span></label>
    <label><input type="radio" name="kind" value="bug"><span class="kchip">🐞 Bug</span></label>
    <label><input type="radio" name="kind" value="shop"><span class="kchip">🏷️ Shop info</span></label>
    <label><input type="radio" name="kind" value="other"><span class="kchip">💬 Other</span></label>
  </div>
  <textarea name="message" required maxlength="2000" rows="3" placeholder="What's on your mind?"></textarea>
  <input type="email" name="email" maxlength="200" placeholder="Email (optional, for a reply)" autocomplete="email">
  <button class="pill tomato">Send</button>
</form>

<details class="abmore"><summary>How to use ThriftList</summary>
  <ul>
    <li><b>Explore:</b> map and list together. Switch between Shop and Give at the top.</li>
    <li><b>Filters:</b> kind, price, deals, open now, the color key, and selling spots.</li>
    <li><b>Tap a shop:</b> hours, directions, reviews and what they take. ♡ saves it.</li>
    <li><b>Lists:</b> your saved shops, neighborhood guides, new shops and your crawl route.</li>
    <li><b>Community:</b> finds people posted, plus sales and flea markets.</li>
    <li><b>Your avatar:</b> profile, badges, giving log and impact.</li>
  </ul>
</details>
<details class="abmore"><summary>Why secondhand matters</summary>
  <p>Many thrift stores here fund shelters, job training and family programs, so shopping and donating there keeps money working in Nashville. And every secondhand find is one less new thing made.</p>
</details>
<p class="fine abfoot">Made in Nashville. No ads, nothing for sale.</p>
`;
