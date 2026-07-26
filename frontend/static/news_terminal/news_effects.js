/**
 * Market Effect Calculator - Comprehensive
 * Determines bullish/bearish impact on Gold (XAU/USD) and NASDAQ (US100)
 * based on economic event type and actual vs forecast values.
 *
 * Logic: Higher than expected = USD strengthens
 *   - Gold: Usually bearish (inverse to USD)
 *   - NASDAQ: Usually bullish (risk-on)
 * Exceptions: FOMC rate hikes hurt both, CPI higher = Gold up (inflation hedge)
 */

window.NCMarketEffect = {

    calculate(title, actual, forecast, previous) {
        var effect = { gold: 'neutral', nasdaq: 'neutral', explanation: '' };

        if (!actual || actual === '-' || actual === '') return effect;

        var t = (title || '').toLowerCase();
        var actualNum = parseFloat(actual.replace(/[%KMBT]/g, ''));
        var forecastNum = parseFloat((forecast || '').replace(/[%KMBT]/g, ''));
        var previousNum = parseFloat((previous || '').replace(/[%KMBT]/g, ''));

        if (isNaN(actualNum)) return effect;

        var isHigher = !isNaN(forecastNum) ? actualNum > forecastNum : (!isNaN(previousNum) && actualNum > previousNum);
        var isLower = !isNaN(forecastNum) ? actualNum < forecastNum : (!isNaN(previousNum) && actualNum < previousNum);

        if (!isHigher && !isLower) return effect;

        // === EMPLOYMENT ===
        if (this._match(t, ['nonfarm', 'payroll', 'adp', 'employment change', 'employment cost', 'average hourly', 'wage', 'jolts', 'job openings', 'participation rate'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong jobs = USD up = Gold down, NASDAQ up' : 'Weak jobs = USD down = Gold up, NASDAQ down';
        }

        // === UNEMPLOYMENT (inverse - higher = bad) ===
        else if (this._match(t, ['unemployment rate', 'unemployment change'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Higher unemployment = USD down = Gold up, NASDAQ down' : 'Lower unemployment = USD up = Gold down, NASDAQ up';
        }

        // === JOBLESS CLAIMS (inverse - higher = bad) ===
        else if (this._match(t, ['jobless claims', 'initial claims', 'unemployment claims'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'More claims = labor market weak = Gold up, NASDAQ down' : 'Fewer claims = labor market strong = Gold down, NASDAQ up';
        }

        // === INFLATION (CPI, PPI, PCE - higher = rate hike fears) ===
        else if (this._match(t, ['cpi', 'consumer price', 'inflation rate', 'core inflation', 'ppi', 'producer price', 'pce', 'personal consumption expenditure', 'core pce', 'core pce price'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Higher inflation = rate hike fears = Gold up, NASDAQ down' : 'Lower inflation = rate cut hopes = Gold down, NASDAQ up';
        }

        // === GDP ===
        else if (this._match(t, ['gdp', 'gross domestic product', 'gdp growth', 'economic growth'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong GDP = USD up = Gold down, NASDAQ up' : 'Weak GDP = USD down = Gold up, NASDAQ down';
        }

        // === PMI ===
        else if (this._match(t, ['pmi', 'ism manufacturing', 'ism services', 'purchasing managers', 'manufacturing pmi', 'services pmi', 'flash manufacturing', 'flash services', 'composite pmi'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong PMI = USD up = Gold down, NASDAQ up' : 'Weak PMI = USD down = Gold up, NASDAQ down';
        }

        // === RETAIL SALES ===
        else if (this._match(t, ['retail sales', 'core retail', 'consumer spending'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong retail = consumer spending up = Gold down, NASDAQ up' : 'Weak retail = consumer spending down = Gold up, NASDAQ down';
        }

        // === CONSUMER CONFIDENCE / SENTIMENT ===
        else if (this._match(t, ['consumer confidence', 'consumer sentiment', 'michigan', 'umich', 'cb consumer', 'business confidence', 'business climate', 'economic sentiment', 'investor confidence', 'gfk', 'zew', 'ifo', 'leading economic'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Higher confidence = risk-on = Gold down, NASDAQ up' : 'Lower confidence = risk-off = Gold up, NASDAQ down';
        }

        // === FOMC / INTEREST RATE ===
        else if (this._match(t, ['fomc', 'interest rate', 'rate decision', 'rate hike', 'rate cut', 'fed funds', 'monetary policy', 'bank rate', 'policy rate', 'cash rate', 'refinancing rate', 'main refinancing', 'deposit facility', 'lending facility', 'repo rate'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Hawkish = higher rates = USD up = Both Gold and NASDAQ down' : 'Dovish = lower rates = USD down = Both Gold and NASDAQ up';
        }

        // === HOUSING ===
        else if (this._match(t, ['housing starts', 'building permits', 'existing home', 'new home sales', 'pending home', 'housing', 'construction output', 'construction spending', 'case-shiller', 'mortgage'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong housing = USD up = Gold down, NASDAQ up' : 'Weak housing = USD down = Gold up, NASDAQ down';
        }

        // === TRADE BALANCE / CURRENT ACCOUNT ===
        else if (this._match(t, ['trade balance', 'trade deficit', 'current account', 'balance of trade', 'goods trade', 'capital balance'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Better trade balance = USD up = Gold down, NASDAQ up' : 'Worse trade balance = USD down = Gold up, NASDAQ down';
        }

        // === DURABLE GOODS ===
        else if (this._match(t, ['durable goods', 'core durable', 'capital goods', 'non-defense'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong orders = business investment up = Gold down, NASDAQ up' : 'Weak orders = business investment down = Gold up, NASDAQ down';
        }

        // === INDUSTRIAL PRODUCTION ===
        else if (this._match(t, ['industrial production', 'manufacturing output', 'mining production'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong production = USD up = Gold down, NASDAQ up' : 'Weak production = USD down = Gold up, NASDAQ down';
        }

        // === JOLTS ===
        else if (this._match(t, ['jolts', 'job openings', 'quit rate', 'layoff'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'More job openings = tight labor = Gold down, NASDAQ up' : 'Fewer openings = labor loosening = Gold up, NASDAQ down';
        }

        // === CRUDE OIL ===
        else if (this._match(t, ['crude oil', 'oil inventories', 'oil stocks', 'petroleum'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'More oil supply = inflationary pressure down = Gold down, NASDAQ up' : 'Less oil supply = inflation up = Gold up, NASDAQ volatile';
        }

        // === NATURAL GAS ===
        else if (this._match(t, ['natural gas', 'gas storage'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'More gas supply = energy prices down = Gold down, NASDAQ up' : 'Less gas supply = energy prices up = Gold up, NASDAQ volatile';
        }

        // === MONEY SUPPLY ===
        else if (this._match(t, ['money supply', 'm1', 'm2', 'm3', 'monetary base'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'More money supply = inflationary = Gold up, NASDAQ up' : 'Less money supply = tightening = Gold down, NASDAQ down';
        }

        // === BOND AUCTIONS (Higher yield = USD up) ===
        else if (this._match(t, ['bond auction', 'bill auction', 'treasury auction', 'note auction', '10-y', '30-y', '5-y', '2-y', '7-y', 'bond yield', 'yield'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Higher yields = USD up = Gold down, NASDAQ down' : 'Lower yields = USD down = Gold up, NASDAQ up';
        }

        // === EXPORTS / IMPORTS ===
        else if (this._match(t, ['export', 'import'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Stronger trade = USD up = Gold down, NASDAQ up' : 'Weaker trade = USD down = Gold up, NASDAQ down';
        }

        // === CONSTRUCTION ===
        else if (this._match(t, ['construction output', 'construction spending', 'construction orders'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong construction = USD up = Gold down, NASDAQ up' : 'Weak construction = USD down = Gold up, NASDAQ down';
        }

        // === WHOLESALE / INVENTORIES ===
        else if (this._match(t, ['wholesale', 'inventory', 'business inventories'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Higher inventories = economic activity up = Gold down, NASDAQ up' : 'Lower inventories = economic slowdown = Gold up, NASDAQ down';
        }

        // === BUDGET / FISCAL ===
        else if (this._match(t, ['budget balance', 'budget deficit', 'fiscal balance', 'government debt', 'fiscal deficit'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Better fiscal position = USD up = Gold down, NASDAQ up' : 'Worse fiscal position = USD down = Gold up, NASDAQ down';
        }

        // === BUSINESS CONFIDENCE (National) ===
        else if (this._match(t, ['business confidence', 'business climate', 'business conditions', 'business outlook', 'business barometer'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Higher business confidence = risk-on = Gold down, NASDAQ up' : 'Lower business confidence = risk-off = Gold up, NASDAQ down';
        }

        // === EMPLOYMENT CHANGE (generic) ===
        else if (this._match(t, ['employment change', 'employment level', 'jobs added', 'jobs created'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'More jobs = USD up = Gold down, NASDAQ up' : 'Fewer jobs = USD down = Gold up, NASDAQ down';
        }

        // === CLAIMANT COUNT (UK employment) ===
        else if (this._match(t, ['claimant count', 'claimant'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'More claimants = UK economy weak = Gold up, NASDAQ down' : 'Fewer claimants = UK economy strong = Gold down, NASDAQ up';
        }

        // === GDT PRICE INDEX (NZ Dairy) ===
        else if (this._match(t, ['gdt price', 'dairy auction'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Higher dairy prices = NZD up = Gold down, NASDAQ up' : 'Lower dairy prices = NZD down = Gold up, NASDAQ down';
        }

        // === EMPLOYMENT COST INDEX ===
        else if (this._match(t, ['employment cost', 'unit labor cost'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Higher labor costs = inflationary = Gold up, NASDAQ down' : 'Lower labor costs = deflationary = Gold down, NASDAQ up';
        }

        // === PERSONAL INCOME / SPENDING ===
        else if (this._match(t, ['personal income', 'personal spending', 'personal income'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Stronger personal finances = USD up = Gold down, NASDAQ up' : 'Weaker personal finances = USD down = Gold up, NASDAQ down';
        }

        // === EMPIRE STATE / PHILLY FED / CHICAGO PMI ===
        else if (this._match(t, ['empire state', 'philadelphia fed', 'philly fed', 'chicago pmi', 'richmond', 'dallas fed', 'kansas city'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bullish' : 'bearish';
            effect.explanation = isHigher ? 'Strong regional manufacturing = USD up = Gold down, NASDAQ up' : 'Weak regional manufacturing = USD down = Gold up, NASDAQ down';
        }

        // === CHALLENGER JOB CUTS (inverse - higher = bad) ===
        else if (this._match(t, ['challenger', 'job cuts', 'layoff announcements'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'More job cuts = labor market weakening = Gold up, NASDAQ down' : 'Fewer job cuts = labor market stable = Gold down, NASDAQ up';
        }

        // === MICHIGAN INFLATION EXPECTATIONS (higher = inflation fears) ===
        else if (this._match(t, ['inflation expectations', 'inflation预期'])) {
            effect.gold = isHigher ? 'bullish' : 'bearish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Higher inflation expectations = rate hike fears = Gold up, NASDAQ down' : 'Lower inflation expectations = rate cut hopes = Gold down, NASDAQ up';
        }

        // === BEIGE BOOK ===
        else if (this._match(t, ['beige book', 'fed survey', 'fed report'])) {
            effect.gold = isLower ? 'bullish' : 'bearish';
            effect.nasdaq = isLower ? 'bearish' : 'bullish';
            effect.explanation = isLower ? 'Dovish Beige Book = USD down = Gold up, NASDAQ down' : 'Hawkish Beige Book = USD up = Gold down, NASDAQ up';
        }

        // === FOMC MINUTES ===
        else if (this._match(t, ['fomc minutes', 'meeting minutes', 'policy minutes'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Hawkish minutes = rate hike signal = Gold down, NASDAQ down' : 'Dovish minutes = rate cut signal = Gold up, NASDAQ up';
        }

        // === RSI / OVERSOLD (generic technical - rare) ===
        else if (this._match(t, ['rsi', 'overbought', 'oversold'])) {
            effect.gold = isHigher ? 'bearish' : 'bullish';
            effect.nasdaq = isHigher ? 'bearish' : 'bullish';
            effect.explanation = isHigher ? 'Overbought condition = pullback likely = Gold down, NASDAQ down' : 'Oversold condition = bounce likely = Gold up, NASDAQ up';
        }

        return effect;
    },

    _match(text, keywords) {
        for (var i = 0; i < keywords.length; i++) {
            if (text.indexOf(keywords[i]) !== -1) return true;
        }
        return false;
    }
};
