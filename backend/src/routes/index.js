import { Router } from 'express';

// Every /api route is registered in this one file (handbook 5.4 and 8).
// Shared file: only ADD your lines inside your own area's blocks (imports at the top,
// routes below). Never rewrite, reorder or delete other people's lines.

// ----- imports: AUTH (Ulukan) -----
// validate and requireAuth can only be imported once in this file. Other areas: use them, don't import them again.
import * as authController from '../controllers/auth.controller.js';
import { authLimiter, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, registerSchema } from '../utils/validators.js';

// ----- imports: CATALOG (Luis, Sidar) -----
// validate is imported under its own name here so this block does not clash with the AUTH block's import.
import * as productsController from '../controllers/products.controller.js';
import * as categoriesController from '../controllers/categories.controller.js';
import { validate as validateCatalog } from '../middleware/validate.js';
import { idParamSchema, productListQuerySchema } from '../utils/validators.js';

// ----- imports: CART (Luis) -----
// Uses requireAuth and validate from the AUTH block above and requireRole from the ADMIN block.
import * as cartController from '../controllers/cart.controller.js';
import {
  cartItemSchema,
  cartMergeSchema,
  cartProductParamSchema,
  cartQuantitySchema,
} from '../utils/validators.js';

// ----- imports: ORDERS (Luis, Ulukan) -----
// Uses requireAuth and validate from the AUTH block and idParamSchema from the CATALOG block.
import * as ordersController from '../controllers/orders.controller.js';
// SCRUM-59 (Luis): POST /checkout. requireRole comes from the ADMIN block below.
import * as checkoutController from '../controllers/checkout.controller.js';
import { checkoutSchema } from '../utils/validators.js';

// ----- imports: WISHLIST (Ulukan) -----
// Uses requireAuth and validate from the AUTH block, cartProductParamSchema from the CART
// block and requireRole from the ADMIN block.
import * as wishlistController from '../controllers/wishlist.controller.js';

// ----- imports: REVIEWS (Luis) -----
// Uses requireAuth and validate from the AUTH block, idParamSchema from the CATALOG block
// and requireRole from the ADMIN block.
import * as reviewsController from '../controllers/reviews.controller.js';
import { optionalAuth } from '../middleware/auth.js';
import { commentDecisionSchema, commentListQuerySchema, reviewCreateSchema } from '../utils/validators.js';

// ----- imports: REFUNDS (Luis) -----
// Uses requireAuth and validate from the AUTH block, idParamSchema from the CATALOG block
// and requireRole from the ADMIN block.
import * as refundsController from '../controllers/refunds.controller.js';
import { refundCreateSchema, refundDecisionSchema, refundListQuerySchema } from '../utils/validators.js';

// ----- imports: CHAT (Ulukan) -----
// Uses validate from the AUTH block and idParamSchema from the CATALOG block.
import * as chatController from '../controllers/chat.controller.js';
import { chatUploadBodySchema, chatUploadQuerySchema } from '../utils/validators.js';

// ----- imports: INVOICES (Murat) -----
// Uses requireAuth and validate from the AUTH block and idParamSchema from the CATALOG block.
import * as invoicesController from '../controllers/invoices.controller.js';

// ----- imports: ADMIN (Neslihan, Murat, Sidar) -----
// Uses requireAuth and validate from the AUTH block above.
import { requireRole } from '../middleware/auth.js';
import * as deliveriesController from '../controllers/deliveries.controller.js';
import { deliveryListQuerySchema, orderStatusSchema } from '../utils/validators.js';
// Product manager catalog and invoices (Murat, SCRUM-77). invoicesController comes from the INVOICES block.
import * as adminCatalogController from '../controllers/adminCatalog.controller.js';
import {
  categoryCreateSchema,
  categorySectionSchema,
  invoiceListQuerySchema,
  productCreateSchema,
  productStockSchema,
  productUpdateSchema,
} from '../utils/validators.js';
// Sales manager prices and discounts (Murat, SCRUM-119).
import * as pricingController from '../controllers/pricing.controller.js';
import { productPricingSchema } from '../utils/validators.js';
// Revenue and profit report (Murat, SCRUM-121).
import * as reportsController from '../controllers/reports.controller.js';
import { profitReportQuerySchema } from '../utils/validators.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ===== AUTH (Ulukan) =====
router.post('/auth/register', authLimiter, validate(registerSchema), authController.register);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.get('/auth/me', requireAuth, authController.me);

// ===== CATALOG (Luis, Sidar) =====
router.get('/categories', categoriesController.list);
router.get('/products', validateCatalog(productListQuerySchema, 'query'), productsController.list);
router.get('/products/:id', validateCatalog(idParamSchema, 'params'), productsController.getById);

// ===== CART (Luis) =====
// SCRUM-146: customers only, like checkout and the wishlist; staff get 403 (req 17).
router.get('/cart', requireAuth, requireRole('CUSTOMER'), cartController.get);
router.post('/cart/items', requireAuth, requireRole('CUSTOMER'), validate(cartItemSchema), cartController.addItem);
router.patch(
  '/cart/items/:productId',
  requireAuth,
  requireRole('CUSTOMER'),
  validate(cartProductParamSchema, 'params'),
  validate(cartQuantitySchema),
  cartController.updateItem,
);
router.delete(
  '/cart/items/:productId',
  requireAuth,
  requireRole('CUSTOMER'),
  validate(cartProductParamSchema, 'params'),
  cartController.removeItem,
);
router.delete('/cart', requireAuth, requireRole('CUSTOMER'), cartController.clear);
router.post('/cart/merge', requireAuth, requireRole('CUSTOMER'), validate(cartMergeSchema), cartController.merge);

// ===== ORDERS (Luis, Ulukan) =====
// Order history (SCRUM-105): the user's own orders; one order for its customer or staff.
router.get('/orders', requireAuth, ordersController.list);
router.get('/orders/:id', requireAuth, validate(idParamSchema, 'params'), ordersController.getById);
// Checkout (SCRUM-59): customers only (handbook 8.3). Pays the cart and answers
// 201 { order, invoice, emailSent }; 400 card/address/empty cart, 402 bank, 409 stock.
router.post('/checkout', requireAuth, requireRole('CUSTOMER'), validate(checkoutSchema), checkoutController.create);
// Cancel (Ulukan, SCRUM-81): the order's customer, only while PROCESSING; stock goes back (req 14).
router.post(
  '/orders/:id/cancel',
  requireAuth,
  requireRole('CUSTOMER'),
  validate(idParamSchema, 'params'),
  ordersController.cancel,
);

// ===== WISHLIST (Ulukan) =====
// SCRUM-80: customers only (handbook 8.4). Every route answers 200 { products }.
router.get('/wishlist', requireAuth, requireRole('CUSTOMER'), wishlistController.list);
router.post(
  '/wishlist',
  requireAuth,
  requireRole('CUSTOMER'),
  validate(cartProductParamSchema),
  wishlistController.add,
);
router.delete(
  '/wishlist/:productId',
  requireAuth,
  requireRole('CUSTOMER'),
  validate(cartProductParamSchema, 'params'),
  wishlistController.remove,
);

// ===== REVIEWS (Luis) =====
// Sprint 3, req 5 (handbook 7.7, 8.4). Contract in docs/API.md.
// Anyone: approved comments, the average and the count; a logged-in customer also gets myReview.
router.get('/products/:id/reviews', optionalAuth, validate(idParamSchema, 'params'), reviewsController.list);
// Customers with the product in a DELIVERED order: 201; 403 not delivered, 409 already reviewed.
router.post(
  '/products/:id/reviews',
  requireAuth,
  requireRole('CUSTOMER'),
  validate(idParamSchema, 'params'),
  validate(reviewCreateSchema),
  reviewsController.create,
);
// Comment approval for the product manager.
router.get(
  '/admin/comments',
  requireAuth,
  requireRole('PRODUCT_MANAGER'),
  validate(commentListQuerySchema, 'query'),
  reviewsController.adminList,
);
router.patch(
  '/admin/comments/:id',
  requireAuth,
  requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(commentDecisionSchema),
  reviewsController.adminDecide,
);

// ===== REFUNDS (Luis) =====
// Sprint 4, SCRUM-116, req 16 (handbook 7.5, 7.7, 8.4). Contract in docs/API.md.
// A customer asks for a refund of a delivered item within 30 days of delivery: 201 PENDING;
// 400 not delivered / too late / too many, 404 not their item, 409 already requested.
router.post('/refunds', requireAuth, requireRole('CUSTOMER'), validate(refundCreateSchema), refundsController.create);
// The customer's own refund requests, newest first.
router.get('/refunds', requireAuth, requireRole('CUSTOMER'), refundsController.listMine);
// SCRUM-117: the sales manager's refund queue and decision. Approving puts the stock back
// and emails the customer the amount: 200 { refund, emailSent }; 400 already decided.
router.get(
  '/admin/refunds',
  requireAuth,
  requireRole('SALES_MANAGER'),
  validate(refundListQuerySchema, 'query'),
  refundsController.adminList,
);
router.patch(
  '/admin/refunds/:id',
  requireAuth,
  requireRole('SALES_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(refundDecisionSchema),
  refundsController.adminDecide,
);

// ===== CHAT (Ulukan) =====
// SCRUM-169, req 13: files in the live chat, for the people in it (customer, guest, the agent who
// claimed it). The chat itself runs on Socket.IO. Contract in docs/API.md.
router.post(
  '/chat/attachments',
  chatController.uploadLimiter,
  chatController.chatViewer,
  validate(chatUploadQuerySchema, 'query'),
  chatController.checkSender,
  chatController.receiveFile,
  validate(chatUploadBodySchema),
  chatController.sendFile,
  chatController.finishUpload,
);
router.get('/chat/attachments/:id', chatController.chatViewer, validate(idParamSchema, 'params'), chatController.openFile);

// ===== INVOICES (Murat) =====
// The invoice PDF: the order's customer, product managers and sales managers only (SCRUM-49, req 4).
router.get('/invoices/:id/pdf', requireAuth, validate(idParamSchema, 'params'), invoicesController.pdf);

// ===== ADMIN (Neslihan, Murat, Sidar) =====
// Delivery list for the product manager (Neslihan, SCRUM-57, req 12).
router.get(
  '/admin/deliveries',
  requireAuth,
  requireRole('PRODUCT_MANAGER'),
  validate(deliveryListQuerySchema, 'query'),
  deliveriesController.list,
);
// Move an order forward: PROCESSING -> IN_TRANSIT -> DELIVERED (Neslihan, SCRUM-60, req 12).
router.patch(
  '/admin/orders/:id/status',
  requireAuth,
  requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(orderStatusSchema),
  deliveriesController.updateStatus,
);

// Product manager: products, categories and stock (Murat, SCRUM-77, req 12). Contract in docs/API.md.
// The sales manager reads the same list for the pricing page (SCRUM-119).
router.get('/admin/products', requireAuth, requireRole('PRODUCT_MANAGER', 'SALES_MANAGER'), adminCatalogController.listProducts);
router.post('/admin/products', requireAuth, requireRole('PRODUCT_MANAGER'), validate(productCreateSchema), adminCatalogController.createProduct);
router.patch(
  '/admin/products/:id',
  requireAuth, requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(productUpdateSchema),
  adminCatalogController.updateProduct,
);
router.delete(
  '/admin/products/:id',
  requireAuth, requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  adminCatalogController.removeProduct,
);
router.patch(
  '/admin/products/:id/stock',
  requireAuth, requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(productStockSchema),
  adminCatalogController.setStock,
);
router.post('/admin/categories', requireAuth, requireRole('PRODUCT_MANAGER'), validate(categoryCreateSchema), adminCatalogController.createCategory);
// SCRUM-154 (Murat): move a category to another shop menu section.
router.patch(
  '/admin/categories/:id',
  requireAuth, requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(categorySectionSchema),
  adminCatalogController.updateCategorySection,
);
router.delete(
  '/admin/categories/:id',
  requireAuth, requireRole('PRODUCT_MANAGER'),
  validate(idParamSchema, 'params'),
  adminCatalogController.deleteCategory,
);
// Every invoice for both managers, newest first, optional ?from=&to= (Murat, SCRUM-77 and SCRUM-120, req 12, 15).
router.get(
  '/admin/invoices',
  requireAuth, requireRole('PRODUCT_MANAGER', 'SALES_MANAGER'),
  validate(invoiceListQuerySchema, 'query'),
  invoicesController.adminList,
);

// Sales manager: the price and the discount of a product (Murat, SCRUM-119, req 15).
// A new discount emails the customers who have the product in their wishlist.
router.patch(
  '/admin/products/:id/price',
  requireAuth, requireRole('SALES_MANAGER'),
  validate(idParamSchema, 'params'),
  validate(productPricingSchema),
  pricingController.setPricing,
);
// Revenue, cost and profit per day between two dates (Murat, SCRUM-121, req 15).
router.get(
  '/admin/reports/profit',
  requireAuth, requireRole('SALES_MANAGER'),
  validate(profitReportQuerySchema, 'query'),
  reportsController.profit,
);

export default router;
