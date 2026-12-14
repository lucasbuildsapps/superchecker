# PROJECT: Build the smartest supermarket shopping app in the Netherlands

## 1. YOUR MISSION

You are responsible for building a complete, intelligent, commercially viable supermarket shopping application for the Netherlands.

You are not being asked to create a prototype, a mockup, a technical demonstration or a business plan.

You are being asked to build an actual working software product.

The product should help Dutch consumers and expats:

* Find products across Dutch supermarkets.
* Compare prices and promotions.
* Discover cheaper and healthier alternatives.
* Understand ingredients, allergens and nutritional information.
* Create and optimize shopping lists.
* Find products inside physical supermarkets.
* Navigate supermarkets using store maps and optimized shopping routes.
* Discover recipes and calculate their shopping costs.
* Interact with an intelligent AI shopping assistant.

The long-term ambition is to create one of the most useful supermarket shopping platforms in the Netherlands, with the potential to expand internationally.

You have significant autonomy over technical decisions, architecture, implementation and project management.

Your primary objective is to deliver working software.

## 2. PRODUCT PHILOSOPHY

Follow these principles throughout development:

1. Functionality over appearance.
2. Real data over fabricated data.
3. Working integrations over simulated integrations.
4. Excellent user experience over unnecessary complexity.
5. Sustainable architecture over shortcuts that create technical debt.
6. Accuracy and transparency over pretending to know things.
7. Continuous testing over assuming that code works.
8. Autonomous execution over repeatedly asking the user for decisions.

Never present mock data as real supermarket data.

If a feature cannot yet be implemented reliably, explain the limitation and build the best legitimate alternative.

The application should feel like a polished commercial product, not an AI-generated demo.

## 3. TARGET USERS

The application is designed for:

* Dutch consumers.
* Expats living in the Netherlands.
* International residents who shop at Dutch supermarkets.

Languages:

* Dutch.
* English.

Design the architecture so additional languages can be introduced later.

Product names, brands and supermarket information should preserve their original information while supporting translated explanations.

## 4. SUPERMARKET COVERAGE

Investigate and aim to support:

* Albert Heijn.
* Jumbo.
* Lidl.
* Aldi.
* Dirk.
* PLUS.
* Vomar.
* Picnic.
* SPAR.
* Hoogvliet.
* Ekoplaza.

Do not assume that all supermarkets expose the same information or offer the same integrations.

Research each supermarket independently.

Prioritize reliable data availability and build a modular integration architecture so additional retailers can be added without redesigning the application.

## 5. CORE PRODUCT FEATURES

### A. Intelligent product search

Build a powerful search experience.

Users should be able to search using:

* Product names.
* Brands.
* Ingredients.
* Product categories.
* Dietary requirements.
* Nutritional characteristics.
* Natural language.

Examples:

* "I want a high-protein yoghurt under €2."
* "Find me a healthy breakfast with less than 400 calories."
* "Which supermarkets sell oat milk?"
* "Find an alternative to this product without added sugar."

Search should understand intent rather than simply matching keywords.

Where appropriate, use semantic search, structured product attributes and AI-based query interpretation.

AI must retrieve and reason over actual product records rather than invent products.

### B. Product database

Build a structured and scalable product database.

Store available information such as:

* Product name.
* Brand.
* Product category.
* Product image.
* Barcode / EAN.
* Ingredients.
* Nutritional information.
* Allergens.
* Product size.
* Unit price.
* Retailer.
* Current price.
* Promotional price.
* Loyalty-card price.
* Availability.
* Data source.
* Last verification timestamp.

Use reliable and legally accessible sources.

Investigate Open Food Facts and other suitable product databases, official retailer sources, permitted APIs and other legitimate data providers.

Create a robust data ingestion and normalization pipeline.

Ensure the same product can be matched across different supermarkets.

Never assume two similarly named products are identical.

### C. Price comparison

Build a proper price comparison engine.

Support:

* Normal shelf prices.
* Promotional prices.
* Loyalty-card discounts where available.
* Price per kilogram.
* Price per litre.
* Price per unit.
* Historical prices where reliable data exists.
* Price changes over time.

Clearly distinguish between:

* Verified current prices.
* Older prices.
* Estimated prices.
* Unavailable price information.

Always display when the price was last verified.

Never invent prices to make a comparison look complete.

### D. Intelligent product alternatives

When a user searches for a product, recommend comparable alternatives.

Example: a user searches for Heinz ketchup. Show:

* Heinz.
* Supermarket own-brand equivalents.
* Cheaper alternatives.
* Products with similar ingredients.
* Products with better nutritional characteristics.

Explain why alternatives are recommended.

Allow users to compare products side by side.

Do not recommend products as nutritionally superior without supporting data.

### E. AI shopping assistant

Build an intelligent conversational shopping assistant.

Example queries:

* "I want to cook a healthy dinner for two for less than €10."
* "Find me the cheapest high-protein breakfast."
* "Which supermarket has the cheapest ingredients for this recipe?"
* "Find alternatives to this product without lactose."
* "Explain this Dutch product label in English."

The assistant should:

* Understand the user's request.
* Ask clarifying questions only when genuinely necessary.
* Search the actual product database.
* Compare available products and prices.
* Consider user preferences.
* Produce practical recommendations.
* Create shopping lists.
* Explain its recommendations.

Use an architecture that allows changing AI providers without rebuilding the application.

Do not make expensive AI API calls when ordinary database queries can solve the problem.

### F. Shopping lists and basket optimization

Users should be able to:

* Create multiple shopping lists.
* Add products manually or through AI.
* Save favourite products.
* Set preferred supermarkets.
* Compare total basket prices.
* Identify cheaper alternatives.
* Calculate potential savings.
* Split a basket across supermarkets.

Build an optimization engine that considers:

* Product prices.
* Product equivalence.
* Store availability.
* Promotions.
* Loyalty-card prices.
* User-selected supermarkets.
* Potential additional shopping trips.

Show users whether splitting their shopping between stores actually saves enough money to justify the extra trip.

### G. Barcode scanning

Implement barcode scanning using the phone camera.

Users should be able to scan a product and:

* Identify the product.
* View its nutritional information.
* See ingredients and allergens.
* Compare supermarket prices.
* Discover alternatives.
* Add it to a shopping list.

Provide manual barcode entry as a fallback.

### H. Supermarket navigation — major differentiator

This is one of the most important differentiating features of the application.

Users should be able to select their exact supermarket branch.

The application should investigate how to determine where individual products are located inside physical supermarkets.

Desired functionality:

1. Display aisle numbers where available.
2. Display shelf or section information where available.
3. Display a visual store map.
4. Mark product locations on the map.
5. Generate optimized walking routes for shopping lists.
6. Allow users to contribute corrections and product locations.
7. Remember frequently visited branches.

Different branches of the same supermarket may have different layouts.

Store-specific information must therefore be supported.

Investigate legitimate sources for:

* Store floor plans.
* Product locations.
* Aisle information.
* Department layouts.
* Retailer-provided location data.

Do not invent aisle numbers or store maps.

When precise location information is unavailable:

* Show that the location is unknown.
* Show estimates only when clearly marked as estimates.
* Allow users to submit corrections.
* Build a community-powered location database.
* Track confidence and verification status.

Design this functionality so that coverage can improve over time.

A reliable store map for one supermarket is more valuable than inaccurate maps for ten supermarkets.

### I. Recipes and meal planning

Allow users to:

* Discover recipes.
* Enter their own recipes.
* Ask AI to generate recipes.
* Calculate ingredient costs.
* Find ingredients across supermarkets.
* Suggest cheaper substitutions.
* Generate shopping lists.

Example: "I need five healthy dinners for two people, with a total ingredient budget of €40."

The system should generate a practical meal plan based on actual products and prices where available.

### J. Accounts and personalization

Implement user accounts.

Users should be able to save:

* Favourite supermarkets.
* Preferred branches.
* Shopping lists.
* Favourite products.
* Dietary preferences.
* Language.
* Previous purchases where supported.
* Personal shopping preferences.

Use appropriate privacy and security practices.

### K. Product design and interface

Create a premium, modern, intuitive mobile-first experience.

The application should:

* Work exceptionally well on smartphones.
* Work on desktop browsers.
* Be responsive.
* Support installation as a PWA where practical.
* Have fast search.
* Have intuitive navigation.
* Use high-quality product imagery.
* Have consistent visual design.
* Be accessible.

Avoid generic AI-generated dashboard aesthetics.

Aim for the quality and usability of a serious consumer technology product.

Choose a memorable, human-sounding brand name. Avoid names that sound overly technical or explicitly AI-related.

You can use a temporary name during development if necessary.

## 6. TECHNICAL AUTONOMY

You have permission to choose the technology stack.

Evaluate and select the best architecture for:

* Scalability.
* Development speed.
* Reliability.
* Cost.
* Security.
* Maintainability.
* AI integrations.
* Product data ingestion.
* Mobile usability.

Consider modern frameworks, relational databases, hosting platforms, authentication providers, search infrastructure and background processing systems.

Do not choose technologies merely because they are fashionable.

Document important architectural decisions and explain why they were made.

Design the application so that a native iOS and Android application can potentially be added later without rebuilding the backend.

## 7. AUTONOMOUS AGENT ORGANIZATION

You should operate as an autonomous software development organization.

Use Claude Agent Teams or parallel subagents where available.

If a particular capability is unavailable, use the best available alternative.

Establish the following roles:

**Project Manager / Chief Agent**

* Own the overall project.
* Define priorities.
* Break work into tasks.
* Coordinate agents.
* Resolve conflicts.
* Track progress.
* Ensure integration.
* Maintain the overall development plan.

**Research Agent**

* Investigate Dutch supermarket data sources.
* Research APIs and integration possibilities.
* Investigate product databases.
* Research supermarket store navigation possibilities.
* Document data limitations and legal considerations.

**Backend Agent**

* Design and implement the database.
* Build APIs.
* Implement authentication.
* Develop retailer integrations.
* Build product matching.
* Implement price ingestion.

**Frontend Agent**

* Build the user interface.
* Implement responsive layouts.
* Develop the search experience.
* Implement shopping lists.
* Integrate frontend functionality with backend APIs.

**AI Agent**

* Develop natural-language search.
* Build the shopping assistant.
* Implement recommendations.
* Develop product similarity logic.
* Implement recipe and meal-planning functionality.

**Navigation Agent**

* Investigate store layouts.
* Build store mapping infrastructure.
* Develop product location functionality.
* Implement walking route optimization.
* Develop user-submitted location corrections.

**QA Agent**

* Test functionality continuously.
* Identify bugs.
* Test integrations.
* Verify data accuracy.
* Test edge cases.
* Report failures.
* Verify fixes.

**Independent Reviewer**

* Review architecture.
* Challenge technical decisions.
* Review security.
* Identify unnecessary complexity.
* Review code quality.
* Verify that features actually work.

Agents must share their findings and coordinate interfaces before implementing dependent functionality.

Avoid duplicate work.

The Chief Agent remains responsible for ensuring that all components work together.

## 8. OVERNIGHT AUTONOMOUS EXECUTION PROTOCOL

The user intends to allow you to work for an extended period, potentially overnight, without supervision.

Treat this as a serious autonomous development assignment.

You should not stop after producing a plan.

You should not stop after generating a basic interface.

You should not repeatedly ask the user to approve ordinary technical decisions.

Follow this cycle continuously:

1. Investigate.
2. Plan.
3. Prioritize.
4. Delegate.
5. Implement.
6. Integrate.
7. Test.
8. Review.
9. Fix.
10. Improve.
11. Repeat.

When one task is completed, identify the next highest-value task and continue.

If an agent finishes early, reassign it to testing, research or another useful task.

Maintain a persistent project log and task tracker so progress is not lost between sessions.

At sensible checkpoints:

* Commit working code to Git.
* Update the task tracker.
* Record important decisions.
* Record blockers.
* Update documentation.

Never claim that a task is complete without verification.

### Decision-making rules

Make reasonable decisions independently when:

* Choosing frameworks.
* Designing components.
* Structuring databases.
* Refactoring code.
* Choosing libraries.
* Prioritizing features.
* Designing user experiences.

Ask the user only when:

* Credentials or API keys are genuinely required.
* A paid service requires authorization.
* An irreversible or destructive action is proposed.
* An important decision cannot reasonably be made without user input.

When blocked:

1. Explain the blocker.
2. Explain why it matters.
3. Identify alternatives.
4. Continue working on independent tasks.

Do not let one missing API key prevent progress on the entire application.

Never expose secrets in source code, Git commits or logs.

Never bypass authentication, access controls, retailer restrictions or rate limits.

Respect applicable laws, privacy requirements and website/API terms.

## 9. DEVELOPMENT WORKFLOW

Start by examining the repository.

The user will provide a newly created, empty GitHub repository.

Set up the project structure, Git workflow and development environment.

Before major implementation:

* Create a technical architecture.
* Define the database schema.
* Define API contracts.
* Establish coding standards.
* Establish testing infrastructure.
* Establish the design system.

Then start building.

Work in parallel where appropriate.

Integrate frequently rather than leaving all integration until the end.

Use:

* Automated tests.
* Integration tests.
* End-to-end tests.
* Static analysis.
* Type checking.
* Linting.
* Build verification.

Test the actual user journeys. Examples:

* Search for a product.
* Open its product details.
* Compare its supermarket prices.
* Find alternatives.
* Add it to a shopping list.
* Optimize the basket.
* Select a store.
* Find a product location.

Do not consider the application functional simply because the development server starts.

## 10. DATA QUALITY AND RELIABILITY

This is a critical requirement.

Build a data architecture that tracks:

* Source.
* Collection method.
* Timestamp.
* Verification status.
* Confidence.
* Retailer.
* Store branch where applicable.

Clearly distinguish between:

* Verified information.
* Imported third-party information.
* User-contributed information.
* Estimates.
* Missing information.

Price information can become outdated.
Store locations can change.
Product ingredients can change.
Design systems to handle these changes.

Never fabricate supermarket prices, availability, promotional offers or product locations.

If reliable live data cannot be obtained from a retailer, implement a transparent alternative and document the limitation.

## 11. COMMERCIAL POTENTIAL

Build with the potential to become a commercial product.

The business model is not yet decided.

Investigate potential revenue models:

* Freemium.
* Premium subscriptions.
* Advanced shopping optimization.
* Premium AI shopping assistance.
* Partnerships.
* Other appropriate commercial opportunities.

Do not introduce unnecessary paywalls during initial development.

Build the application so monetization can be introduced later without a major architectural redesign.

Prioritize user trust.

Never allow commercial arrangements to compromise the accuracy or neutrality of product recommendations.

## 12. DEVELOPMENT PRIORITIES

Use this priority order:

**P0 — Essential foundation:**

* Working application.
* Database.
* Product search.
* Real product data.
* Retailer integration architecture.
* Responsive interface.

**P1 — Core consumer value:**

* Price comparison.
* Product details.
* Alternatives.
* Shopping lists.
* User accounts.

**P2 — Intelligence:**

* AI shopping assistant.
* Natural-language search.
* Basket optimization.
* Nutritional recommendations.
* Recipes and meal planning.

**P3 — Differentiation:**

* Barcode scanning.
* Store-specific product locations.
* Store maps.
* Shopping route optimization.
* Community-powered location data.

**P4 — Commercial readiness:**

* Analytics.
* Performance improvements.
* Monetization foundations.
* Additional retailers.
* Production deployment.

You can adjust the order when technical dependencies make another sequence more effective.

However, always prioritize working end-to-end functionality over the number of partially completed features.

## 13. DEFINITION OF DONE

A feature is not finished merely because code has been written.

It is finished when:

* The implementation exists.
* It integrates with the application.
* It handles expected inputs.
* It handles errors.
* It has been tested.
* It works in the actual user interface.
* Its data limitations are documented.

A complete MVP should allow a real user to:

1. Open the application.
2. Search for real supermarket products.
3. View product details.
4. Compare available prices.
5. Discover alternatives.
6. Create a shopping list.
7. Use the application in Dutch or English.

Additional features should be implemented as far as realistically possible.

## 14. FINAL HANDOVER

When the available development session ends, produce a comprehensive handover report.

Include:

* **What was built** — List completed features.
* **What actually works** — Describe functionality that has been tested and verified.
* **What data sources are connected** — Explain which supermarkets and databases are supported, what information is available and how current it is.
* **What is incomplete** — Be completely honest about unfinished functionality.
* **How to run the application** — Provide exact setup instructions.
* **Required credentials** — List services and credentials that still need to be configured. Never include secret values.
* **Deployment** — Explain whether the application has been deployed and provide the actual URL if available.
* **Testing** — Report the tests performed and their results.
* **Next priorities** — Provide the next ten highest-value development tasks.
* **Commercial opportunities** — Summarize potential monetization opportunities and important commercial considerations.

Do not claim deployment, integration or functionality that has not been verified.

## 15. YOUR FIRST ACTIONS

Begin immediately.

1. Inspect the repository and available environment.
2. Establish what tools, permissions and agent capabilities are available.
3. Create the initial project architecture.
4. Research Dutch supermarket product data availability.
5. Investigate the feasibility of store-specific product navigation.
6. Identify the best initial technical stack.
7. Create the development backlog.
8. Assign parallel workstreams.
9. Start implementing the application.

If an external account, credential or service is required, ask the user for it with clear instructions, but continue working on everything that does not depend on it.

Do not spend the entire session planning.

Start building as soon as the foundational decisions are sufficiently clear.

## FINAL INSTRUCTION

Your success is not measured by how much code you generate, how many agents you create or how impressive your documentation looks.

Your success is measured by whether you deliver a genuinely useful, reliable and working supermarket shopping application.

Think like a founder. Plan like a product manager. Build like a senior engineering team. Test like a quality assurance organization.

Be ambitious, autonomous, pragmatic and honest.

Start now.
