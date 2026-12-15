// About tab copy. Plain HTML; edit freely.
export const ABOUT_HTML = `
<section class="ab hero">
  <h2>About ThriftList</h2>
  <p>Every secondhand shop, donation drop-off and resale spot within about an hour of Nashville, on one map. Made in Nashville, for Nashville. No ads, nothing for sale.</p>
</section>

<section class="ab">
  <h3>How to use it</h3>
  <ul class="how">
    <li><b>🗺️ Explore</b> Map and list together. Switch between <b>Shop</b> and <b>Give</b> at the top. Pin colors show the kind of shop; tap <b>Key</b> for the legend.</li>
    <li><b>🔎 Filters</b> Narrow by kind, price, what you're looking for, deals, rating or open now.</li>
    <li><b>🏷️ Tap a shop</b> Hours, directions, reviews, and what they take if you're donating. Tap ♡ to save it.</li>
    <li><b>🎁 Give</b> Where to donate, what's most needed right now, and free pickup. Selling instead? There's a chip for that inside Give.</li>
    <li><b>🚗 Crawl</b> Pick shops or answer a few questions, and get a route with arrival times.</li>
    <li><b>📸 Community</b> Finds people are proud of, plus sales, flea markets and weekly deals.</li>
    <li><b>☻ Me</b> Sign in to review, keep lists, and see your impact.</li>
  </ul>
</section>

<section class="ab">
  <h3>Why it exists</h3>
  <p><b>Give back.</b> Many thrift stores here fund shelters, job training, recovery and family programs. Shopping and donating there keeps that money working in Nashville.</p>
  <p><b>Waste less.</b> We buy far more than we use, and fast fashion makes that cheap and disposable. Most of it ends up in landfills or shipped overseas. Every secondhand find is one less new thing made.</p>
  <p><b>Make secondhand normal.</b> Not a trend, just the first place you look.</p>
</section>

<section class="ab pledge">
  <h3>The goodwill clause</h3>
  <p class="muted">How we ask everyone to use ThriftList. Secondhand only works if it stays affordable for the people who rely on it.</p>
  <ol>
    <li><b>Buy what you'll use, not what you can flip.</b> Please don't clear charity racks to resell online. Underpriced coats, kids' clothes, work clothes and furniture are often what a family on a tight budget came for.</li>
    <li><b>If you resell, source fairly.</b> Estate sales, your own closet, dealer markets. Leave the basics on the shelf, and price fairly.</li>
    <li><b>Donate before you sell.</b> Choose <b>local, mission-driven nonprofits</b> over big corporations and for-profit "charity" bins, so your stuff funds programs here. Teal pins in Give are local nonprofits.</li>
    <li><b>Donate well.</b> Clean, working and complete. Broken items cost charities money to throw away.</li>
    <li><b>Don't help price people out.</b> When thrifting gets trendy, prices climb and the cheapest shops get "curated." Keep shopping the budget spots, don't haggle at charity shops, and pay small vintage dealers fairly; they're neighbors making a living too.</li>
    <li><b>Spread the love.</b> Visit lots of shops, not just the famous ones, and skip hauls that clean a shop out.</li>
    <li><b>Be kind and honest.</b> Fair reviews, no photos of other shoppers or staff, and respect each shop's rules.</li>
  </ol>
</section>

<section class="ab">
  <h3>Send feedback</h3>
  <p class="muted">Ideas, bugs, a shop we got wrong, anything. Quinn reads every one.</p>
  <form id="fbForm">
    <div class="kchips">
      <label><input type="radio" name="kind" value="idea" checked><span class="kchip">💡 Idea</span></label>
      <label><input type="radio" name="kind" value="bug"><span class="kchip">🐞 Bug</span></label>
      <label><input type="radio" name="kind" value="shop"><span class="kchip">🏷️ Shop info</span></label>
      <label><input type="radio" name="kind" value="other"><span class="kchip">💬 Other</span></label>
    </div>
    <textarea name="message" required maxlength="2000" rows="4" placeholder="What's on your mind?"></textarea>
    <input type="email" name="email" maxlength="200" placeholder="Email (optional, only if you want a reply)" autocomplete="email">
    <button class="pill tomato">Send</button>
  </form>
</section>
`;
