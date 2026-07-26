"""
Economic event reference data with 'why it matters' explanations.
Modeled after Forex Factory's event descriptions.
"""

EVENT_REFERENCE = {
    'Nonfarm Payrolls': {
        'why': 'The single most market-moving US economic release. Measures new jobs created excluding farming. Strong NFP = strong economy = USD up, Gold down, mixed for NASDAQ.',
        'effect': 'If Actual > Forecast: USD Strengthens, Gold Down, NASDAQ Up',
        'frequency': 'Monthly (1st Friday)',
    },
    'Unemployment Rate': {
        'why': 'Percentage of labor force unemployed. Falling unemployment signals economic strength. Fed watches this closely for rate decisions.',
        'effect': 'If Actual < Forecast: USD Strengthens, Gold Down',
        'frequency': 'Monthly (1st Friday)',
    },
    'Average Hourly Earnings m/m': {
        'why': 'Measures wage growth. Rising wages = inflationary pressure = potential rate hikes. Key input for Fed policy.',
        'effect': 'If Actual > Forecast: USD Strengthens (inflationary)',
        'frequency': 'Monthly (1st Friday)',
    },
    'CPI m/m': {
        'why': 'Consumer Price Index - the primary inflation measure. Higher CPI = more likely Fed raises rates = USD up, Gold volatile.',
        'effect': 'If Actual > Forecast: USD Strengthens, Gold initially Down then Up',
        'frequency': 'Monthly (mid-month)',
    },
    'CPI y/y': {
        'why': 'Year-over-year inflation rate. The Fed targets 2%. Above target = hawkish Fed = rate hikes.',
        'effect': 'If Actual > Forecast: USD Strengthens, Bond Yields Up',
        'frequency': 'Monthly (mid-month)',
    },
    'Core CPI m/m': {
        'why': 'CPI excluding food and energy - the Fed preferred inflation gauge. Less volatile, shows underlying trend.',
        'effect': 'If Actual > Forecast: USD Strengthens, Rate Hike odds increase',
        'frequency': 'Monthly (mid-month)',
    },
    'PPI m/m': {
        'why': 'Producer Price Index - measures wholesale inflation. Leading indicator of consumer price changes.',
        'effect': 'If Actual > Forecast: USD Slightly Stronger',
        'frequency': 'Monthly (mid-month)',
    },
    'Core PCE Price Index m/m': {
        'why': 'The Fed\'s PREFERRED inflation measure. Used for policy decisions. More important than CPI for long-term rates.',
        'effect': 'If Actual > Forecast: USD Strengthens, Rate Hike odds increase significantly',
        'frequency': 'Monthly (last business day)',
    },
    'Advance GDP q/q': {
        'why': 'First estimate of economic growth. Strong GDP = economy healthy = USD up. Can be revised later.',
        'effect': 'If Actual > Forecast: USD Strengthens, Stock Market Up',
        'frequency': 'Quarterly (last week of month)',
    },
    'Preliminary GDP q/q': {
        'why': 'Second estimate of GDP. Usually closer to final. Revisions can move markets.',
        'effect': 'If revised up from advance: USD Strengthens',
        'frequency': 'Quarterly',
    },
    'Final GDP q/q': {
        'why': 'Final GDP estimate. Market impact usually smaller as already priced in, but large revisions move markets.',
        'effect': 'Large revisions from preliminary: USD moves accordingly',
        'frequency': 'Quarterly',
    },
    'ISM Manufacturing PMI': {
        'why': 'Leading indicator of manufacturing health. Above 50 = expansion, below 50 = contraction. Key for Gold and NASDAQ.',
        'effect': 'If Actual > Forecast: USD Strengthens, Stock Market Up',
        'frequency': 'Monthly (1st business day)',
    },
    'ISM Services PMI': {
        'why': 'Measures services sector health (80% of US economy). Above 50 = expansion. Less volatile than manufacturing.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (3rd business day)',
    },
    'Retail Sales m/m': {
        'why': 'Measures consumer spending - 70% of US economy. Strong retail = strong economy = USD up.',
        'effect': 'If Actual > Forecast: USD Strengthens, Stock Market Up',
        'frequency': 'Monthly (mid-month)',
    },
    'Core Retail Sales m/m': {
        'why': 'Retail sales excluding autos. Better measure of underlying consumer trends.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (mid-month)',
    },
    'Initial Jobless Claims': {
        'why': 'Weekly measure of new unemployment filings. Rising claims = weakening labor market. Leading indicator.',
        'effect': 'If Actual > Forecast: USD Weakens (more layoffs)',
        'frequency': 'Weekly (Thursday)',
    },
    'CB Consumer Confidence': {
        'why': 'Measures consumer optimism about economy and jobs. High confidence = more spending = economic growth.',
        'effect': 'If Actual > Forecast: USD Strengthens, Stock Market Up',
        'frequency': 'Monthly (last Tuesday)',
    },
    'Michigan Consumer Sentiment Prelim': {
        'why': 'Early consumer sentiment reading. Includes inflation expectations which Fed watches closely.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (2nd Friday)',
    },
    'Michigan Consumer Sentiment Final': {
        'why': 'Final consumer sentiment reading. Inflation expectations component is key for Fed.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (last Friday)',
    },
    'FOMC Statement': {
        'why': 'The MOST important event for all markets. Fed announces interest rate decision and policy outlook. Moves everything.',
        'effect': 'Hawkish (rate hike): USD Up, Gold Down, NASDAQ Down. Dovish (rate cut): USD Down, Gold Up, NASDAQ Up',
        'frequency': '8 times per year',
    },
    'FOMC Press Conference': {
        'why': 'Fed Chair explains the decision. Watch for tone, forward guidance, and hints about future moves.',
        'effect': 'Hawkish tone: USD Up. Dovish tone: USD Down',
        'frequency': '8 times per year',
    },
    'FOMC Minutes': {
        'why': 'Detailed notes from FOMC meeting released 3 weeks later. Reveals internal disagreements and future direction.',
        'effect': 'Reveals hawkish lean: USD Up. Reveals dovish lean: USD Down',
        'frequency': '8 times per year',
    },
    'Federal Funds Rate': {
        'why': 'The interest rate at which banks lend to each other overnight. The primary tool of US monetary policy.',
        'effect': 'Higher than expected: USD Up, Gold Down, NASDAQ Down',
        'frequency': '8 times per year',
    },
    'Durable Goods Orders m/m': {
        'why': 'Measures orders for long-lasting manufactured goods. Leading indicator of industrial activity and business investment.',
        'effect': 'If Actual > Forecast: USD Strengthens, Stock Market Up',
        'frequency': 'Monthly (~25th)',
    },
    'Core Durable Goods Orders m/m': {
        'why': 'Durable goods excluding transportation. Better measure of underlying business investment trends.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~25th)',
    },
    'Housing Starts m/m': {
        'why': 'Number of new residential construction projects started. Leading indicator of economic health and consumer confidence.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~17th)',
    },
    'Building Permits m/m': {
        'why': 'Number of building permits issued. Leading indicator of future housing construction.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~17th)',
    },
    'Trade Balance': {
        'why': 'Difference between imports and exports. Large deficit = more USD flowing out = potentially USD weakening.',
        'effect': 'If deficit narrower than forecast: USD Strengthens',
        'frequency': 'Monthly (~25th)',
    },
    'Crude Oil Inventories': {
        'why': 'Weekly change in US crude oil stockpiles. Rising inventories = lower oil prices. Affects Gold via inflation expectations.',
        'effect': 'If Actual > Forecast: Oil Down, Gold slightly Down',
        'frequency': 'Weekly (Wednesday)',
    },
    'Chicago PMI': {
        'why': 'Regional manufacturing/services index for Chicago area. Leading indicator of national economic activity.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (last business day)',
    },
    'Empire State Manufacturing Index': {
        'why': 'New York region manufacturing activity. Early indicator of national manufacturing trends.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~15th)',
    },
    'Philly Fed Manufacturing Index': {
        'why': 'Philadelphia region manufacturing survey. Important leading indicator for national ISM data.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (3rd Thursday)',
    },
    'Industrial Production m/m': {
        'why': 'Measures output of factories, mines, and utilities. Shows capacity utilization and economic activity.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~15th)',
    },
    'Personal Income m/m': {
        'why': 'Change in income earned by consumers. More income = more spending potential = economic growth.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (last business day)',
    },
    'Personal Spending m/m': {
        'why': 'Change in consumer spending. Direct measure of economic activity from consumer side.',
        'effect': 'If Actual > Forecast: USD Strengthens, Stock Market Up',
        'frequency': 'Monthly (last business day)',
    },
    'New Home Sales': {
        'why': 'Number of new homes sold. Leading indicator of housing market health and consumer confidence.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~25th)',
    },
    'Existing Home Sales': {
        'why': 'Number of existing homes sold. Shows housing market momentum and consumer ability to make large purchases.',
        'effect': 'If Actual > Forecast: USD Strengthens',
        'frequency': 'Monthly (~21st)',
    },
    'JOLTS Job Openings': {
        'why': 'Number of unfilled job positions. High openings = tight labor market = wage inflation pressure.',
        'effect': 'If Actual > Forecast: USD Strengthens (labor market tight)',
        'frequency': 'Monthly (first week after NFP)',
    },
    'ADP Nonfarm Employment Change': {
        'why': 'Private payrolls estimate released 2 days before NFP. Markets use it to preview Friday\'s official number.',
        'effect': 'If Actual > Forecast: NFP expectations rise, USD Strengthens',
        'frequency': 'Monthly (2 days before NFP)',
    },
    'Natural Gas Storage': {
        'why': 'Weekly change in natural gas stockpiles. Affects energy prices and inflation expectations.',
        'effect': 'If Actual > Forecast: Natural Gas prices down',
        'frequency': 'Weekly (Thursday)',
    },
}


def get_event_explanation(title):
    """Get the 'why it matters' explanation for an economic event."""
    for key, ref in EVENT_REFERENCE.items():
        if key.lower() in title.lower() or title.lower() in key.lower():
            return ref
    return None


def get_all_categories_with_effects():
    """Get all categories with their market effects for the UI filter."""
    return EVENT_REFERENCE
