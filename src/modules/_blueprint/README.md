# Module Blueprint (Template)

**DO NOT IMPORT FROM THIS FOLDER.** This folder serves as a structural template for creating new modules in the `parkflow-backend`. It follows the **Layered Architecture** pattern to ensure scalability, testability, and separation of concerns.

---

## Folder Structure Breakdown

| File | Layer | Responsibility |
| :--- | :--- | :--- |
| `_blueprint.routes.ts` | **Entry** | Defines HTTP endpoints and maps them to controllers. |
| `_blueprint.controller.ts` | **HTTP** | Handles `req` and `res`. Validates input and sends status codes. |
| `_blueprint.service.ts` | **Logic** | The "Brain." Handles business rules and orchestrates data flow. |
| `_blueprint.repo.ts` | **Data** | The only place allowed to use **Drizzle ORM** queries. |
| `_blueprint.types.ts` | **Meta** | Stores Zod schemas and TypeScript interfaces for the module. |

---

## How to Create a New Module

To create a new feature (e.g., `users`):

1. **Copy** the `_template` folder.
2. **Rename** the folder to your feature name (e.g., `users`).
3. **Rename** the files inside to match:
   - `users.routes.ts`
   - `users.controller.ts`, etc.
4. **Refactor** the code:
   - Replace the word `Blueprint` with `Product` (case-sensitive).
   - Update your Zod schemas in `.types.ts`.
5. **Register** the new route in your main `src/router/index.ts`:
   ```typescript
   import productRoutes from "@/modules/users/users.routes.js";
   router.use("/users", productRoutes);
